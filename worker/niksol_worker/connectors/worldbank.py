"""World Bank connectors.

* worldbank_notices — search.worldbank.org/api/v2/procnotices (CC BY 4.0).
  Tenders, EOIs, prequalification, general procurement notices, and contract
  award notices (awarded bidders parsed from the official notice text).
* worldbank_awards — Finances One dataset DS00005, Contract Awards in
  Investment Project Financing (CC BY 4.0). One record per WB contract number;
  rows sharing a contract number are consortium / JV members.
"""
from __future__ import annotations

import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from ..models import AwardRecord, ContractRef, Page, RawItem, SupplierRef, TenderRecord
from ..normalize import clean, html_to_text, local_deadline, parse_date, parse_datetime, parse_money
from .base import Connector

NOTICES_URL = "https://search.worldbank.org/api/v2/procnotices"
AWARDS_URL = "https://datacatalogapi.worldbank.org/dexapps/fone/api/apiservice"
NOTICE_PAGE = "https://projects.worldbank.org/en/projects-operations/procurement-detail/{id}"
PROJECT_PAGE = "https://projects.worldbank.org/en/projects-operations/project-detail/{id}"

NOTICE_KINDS = {
    "invitation for bids": "invitation_for_bids",
    "request for bids": "invitation_for_bids",
    "request for expression of interest": "request_for_expression_of_interest",
    "invitation for prequalification": "prequalification",
    "request for prequalification": "prequalification",
    "general procurement notice": "general_procurement_notice",
    "request for quotations": "request_for_quotation",
    "request for proposals": "request_for_proposal",
    "contract award": "contract_award_notice",
}
GROUPS = {"GO": "goods", "CW": "works", "CS": "consulting_services", "NC": "non_consulting_services"}
INTERNATIONAL_METHODS = re.compile(r"\b(international|ICB|IRFB|IRFP|open international)\b", re.I)
NATIONAL_METHODS = re.compile(r"\b(national|NCB|NRFB|local)\b", re.I)


def _notice_date(p: dict) -> datetime | None:
    return parse_datetime(p.get("noticedate")) or parse_datetime(p.get("submission_date"))


class WorldBankNotices(Connector):
    key = "worldbank_notices"
    version = "1.0.0"

    def fetch(self, checkpoint: dict):
        page_size = int(self.cfg("page_size", 500))
        overlap = int(self.cfg("overlap_days", 3))
        max_pages = int(self.cfg("max_pages", 400))
        if self.ctx.mode == "backfill" or not checkpoint.get("watermark"):
            days = int(self.cfg("lookback_days", self.cfg("initial_lookback_days", 60)))
            stop_before = (self.ctx.now - timedelta(days=days)).date()
        else:
            stop_before = date.fromisoformat(checkpoint["watermark"]) - timedelta(days=overlap)
        params_base = {"format": "json", "rows": page_size, "srt": "noticedate", "order": "desc"}
        if self.cfg("country_code"):
            params_base["project_ctry_code"] = self.cfg("country_code")
        newest = checkpoint.get("watermark")
        for page_no in range(max_pages):
            data = self.ctx.http.get(NOTICES_URL, params={**params_base, "os": page_no * page_size})
            notices = data.get("procnotices") or []
            if not notices:
                break
            items, oldest = [], None
            for p in notices:
                nd = _notice_date(p)
                if nd:
                    oldest = nd.date() if oldest is None else min(oldest, nd.date())
                    if newest is None or nd.date().isoformat() > newest:
                        newest = nd.date().isoformat()
                if nd and nd.date() < stop_before:
                    continue
                kind = NOTICE_KINDS.get((p.get("notice_type") or "").strip().lower(), "other")
                items.append(RawItem(
                    source_record_id=p["id"],
                    record_type="award_notice" if kind == "contract_award_notice" else "tender_notice",
                    payload=p, source_url=NOTICE_PAGE.format(id=p["id"]), published_at=nd))
            self._newest = newest
            yield Page(items=items, label=f"offset {page_no * page_size}")
            if oldest is not None and oldest < stop_before:
                break
            if len(notices) < page_size:
                break

    def final_checkpoint(self, checkpoint: dict) -> dict | None:
        newest = getattr(self, "_newest", None)
        if newest and self.ctx.mode != "test" and not self.cfg("country_code"):
            return {**checkpoint, "watermark": max(newest, checkpoint.get("watermark") or newest)}
        return None

    # ------------------------------------------------------------------
    def normalize(self, item: RawItem):
        p = item.payload
        kind = NOTICE_KINDS.get((p.get("notice_type") or "").strip().lower(), "other")
        country = self.ctx.countries.resolve(p.get("project_ctry_name"))
        text = html_to_text(p.get("notice_text"))
        published = _notice_date(p)
        if kind == "contract_award_notice":
            award = self._award_from_notice(p, text, country, item.source_url)
            return [award] if award else []
        tz = self.ctx.countries.timezone(country)
        deadline, date_only = local_deadline(p.get("submission_deadline_date"), p.get("submission_deadline_time"), tz)
        method = p.get("procurement_method_name")
        scope = "unknown"
        if method and INTERNATIONAL_METHODS.search(method):
            scope = "international"
        elif method and NATIONAL_METHODS.search(method):
            scope = "national"
        contact = {k: clean(p.get(f"contact_{k}")) for k in ("name", "organization", "email", "phone_no", "address", "web_url", "ctry_name")}
        contact = {k: v for k, v in contact.items() if v}
        if contact:
            contact["verification_status"] = "officially_published"
        deadline_raw = None
        if p.get("submission_deadline_date"):
            deadline_raw = f"{p['submission_deadline_date'][:10]} {p.get('submission_deadline_time') or ''}".strip()
            deadline_raw += f" (local time; timezone not stated, assumed {tz})" if tz else " (timezone not stated)"
        description = clean(text, 60000)
        title = clean(p.get("bid_description")) or clean(p.get("project_name")) or p["id"]
        return [TenderRecord(
            source_record_id=p["id"], title=title, description=description,
            reference_number=clean(p.get("bid_reference_no")), external_project_id=clean(p.get("project_id")),
            project_name=clean(p.get("project_name")), funding_org_code="WB",
            original_language=(p.get("notice_lang_name") or "English")[:2].lower() if p.get("notice_lang_name") else None,
            notice_type_raw=p.get("notice_type"), notice_kind=kind, source_status=p.get("notice_status"),
            lifecycle_status="cancelled" if (p.get("notice_status") or "").lower() == "cancelled" else "published",
            country_code=country, location=p.get("project_ctry_name"),
            procuring_entity=clean(p.get("contact_organization")),
            procurement_method=method, procurement_method_code=p.get("procurement_method_code"),
            procurement_category=GROUPS.get(p.get("procurement_group") or "", p.get("procurement_group")),
            bidding_scope=scope, published_at=published, deadline_at=deadline, deadline_raw=deadline_raw,
            deadline_timezone=tz if deadline else None, deadline_is_date_only=date_only,
            source_url=item.source_url, contact=contact,
            source_codes=[c for c in [p.get("procurement_group"), p.get("procurement_method_code")] if c],
            extra_classification={"deadline_assumption": "country_timezone"} if deadline and tz else {},
        )]

    # ------------------------------------------------------------------
    def _award_from_notice(self, p: dict, text: str | None, country: str | None, url: str | None) -> AwardRecord | None:
        if not text:
            return None
        lines = [ln.strip() for ln in text.split("\n") if ln.strip()]
        fields = parse_label_values(lines)
        suppliers = parse_awarded_bidders(lines, self.ctx.countries)
        flags = []
        if not suppliers:
            flags.append("awardee_not_parsed")
        amounts = [s.amount for s in suppliers if s.amount]
        currencies = {s.currency for s in suppliers if s.currency}
        amount = sum(amounts) if amounts and len(currencies) == 1 else None
        if len(currencies) > 1:
            flags.append("multiple_currencies")
        if len(suppliers) > 1:
            for s in suppliers:
                s.role = "unknown"  # multiple awardees may be separate lots, not a consortium
        elif suppliers:
            suppliers[0].role = "sole_awardee"
        scope = fields.get("scope of contract") or p.get("bid_description")
        return AwardRecord(
            source_record_id=p["id"], title=clean(p.get("bid_description")) or clean(scope) or p["id"],
            description=clean(scope), reference_number=clean(fields.get("bid/contract reference no") or p.get("bid_reference_no")),
            external_project_id=clean(p.get("project_id")), project_name=clean(p.get("project_name")),
            funding_org_code="WB", country_code=country, location=p.get("project_ctry_name"),
            procurement_method=p.get("procurement_method_name"),
            procurement_category=GROUPS.get(p.get("procurement_group") or "", p.get("procurement_group")),
            award_date=parse_date(fields.get("date notification of award issued")),
            duration_text=fields.get("duration of contract"),
            amount=amount, currency=next(iter(currencies)) if len(currencies) == 1 else None,
            amount_basis="signed_contract_price" if amount else "unknown",
            status="active", source_url=url, notice_url=url, suppliers=suppliers,
            source_confidence="high" if suppliers else "low", data_quality_flags=flags)


LABELS = ["project", "loan/credit/tf info", "bid/contract reference no", "procurement method", "scope of contract",
          "notice version no", "date notification of award issued", "duration of contract"]


def parse_label_values(lines: list[str]) -> dict[str, str]:
    out: dict[str, str] = {}
    for i, ln in enumerate(lines):
        key = ln.rstrip(":").strip().lower()
        if key in LABELS and i + 1 < len(lines):
            nxt = lines[i + 1]
            if nxt == "(YYYY/MM/DD)" and i + 2 < len(lines):
                nxt = lines[i + 2]
            out.setdefault(key, nxt)
    return out


_BIDDER = re.compile(r"^(.+?)\s*\((\d{3,})\)\s*$")
_SECTION_END = re.compile(r"^(Evaluated|Rejected|Disqualified|Non-?responsive)\s+(Bidder|Firm|Consultant)", re.I)
_AWARDED = re.compile(r"^Awarded\s+(Bidder|Firm|Consultant)", re.I)
_SIGNED = re.compile(r"^Signed Contract [Pp]rice", re.I)


def parse_awarded_bidders(lines: list[str], countries) -> list[SupplierRef]:
    suppliers: list[SupplierRef] = []
    in_awarded = False
    current: SupplierRef | None = None
    i = 0
    while i < len(lines):
        ln = lines[i]
        if _AWARDED.match(ln):
            in_awarded = True
        elif _SECTION_END.match(ln):
            in_awarded = False
            current = None
        elif in_awarded:
            m = _BIDDER.match(ln)
            if m and not ln.lower().startswith(("bid price", "evaluated", "signed", "final")):
                current = SupplierRef(name=clean(m.group(1)), source_supplier_id=m.group(2))
                suppliers.append(current)
                if i + 1 < len(lines) and not lines[i + 1].lower().startswith(("country:", "bid price")):
                    current.address = lines[i + 1]
            elif current and ln.lower().startswith("country:"):
                current.country_name = ln.split(":", 1)[1].strip()
                current.country_code = countries.resolve(current.country_name)
            elif current and _SIGNED.match(ln) and i + 1 < len(lines):
                amt, cur = parse_money(lines[i + 1])
                if amt:
                    current.amount, current.currency, current.amount_basis = amt, cur, "signed_contract_price"
        i += 1
    return suppliers


# ---------------------------------------------------------------------------
class WorldBankAwards(Connector):
    key = "worldbank_awards"
    version = "1.0.0"

    def _fiscal_years(self) -> list[int]:
        now = self.ctx.now
        current = now.year + 1 if now.month >= 7 else now.year  # WB FY runs July-June
        back = int(self.cfg("fiscal_years_back", 1))
        if self.ctx.mode == "backfill":
            back = int(self.cfg("backfill_fiscal_years", 4))
        if self.cfg("fiscal_year"):
            return [int(self.cfg("fiscal_year"))]
        return [current - i for i in range(back + 1)]

    def fetch(self, checkpoint: dict):
        top = int(self.cfg("page_size", 1000))
        max_pages = int(self.cfg("max_pages", 200))
        for fy in self._fiscal_years():
            groups: dict[str, list[dict]] = defaultdict(list)
            filt = f"fiscal_year={fy}"
            if self.cfg("country_code"):
                filt += f" and borrower_country_code='{self.cfg('country_code')}'"
            total = None
            for page_no in range(max_pages):
                data = self.ctx.http.get(AWARDS_URL, params={
                    "datasetId": self.cfg("dataset_id", "DS00005"), "resourceId": self.cfg("resource_id", "RS00005"),
                    "type": "json", "top": top, "skip": page_no * top, "filter": filt})
                rows = data.get("data") or []
                total = data.get("count", total)
                for r in rows:
                    key = r.get("wb_contract_number") or f"{r.get('project_id')}:{r.get('borrower_contract_reference_number')}:{r.get('supplier_id')}"
                    groups[str(key)].append(r)
                if len(rows) < top or (self.ctx.mode == "test" and page_no >= 0):
                    break
            items = [RawItem(source_record_id=f"WB-C{k}", record_type="award",
                             payload={"contract_number": k, "rows": sorted(v, key=lambda r: str(r.get("supplier_id")))},
                             source_url=PROJECT_PAGE.format(id=v[0].get("project_id")) if v[0].get("project_id") else None,
                             published_at=parse_datetime(v[0].get("contract_signing_date")))
                     for k, v in groups.items()]
            # split into pages of 500 so commits/checkpoints stay small
            for start in range(0, len(items), 500):
                yield Page(items=items[start:start + 500], label=f"FY{fy} {start}/{len(items)} (rows reported: {total})")

    def normalize(self, item: RawItem):
        rows = item.payload["rows"]
        first = rows[0]
        country = self.ctx.countries.resolve(first.get("borrower_country_code")) or \
            self.ctx.countries.resolve(first.get("borrower_country"))
        suppliers = []
        consortium = len(rows) > 1
        for r in rows:
            suppliers.append(SupplierRef(
                name=clean(r.get("supplier")) or "Unknown supplier",
                country_code=self.ctx.countries.resolve(r.get("supplier_country_code")) or self.ctx.countries.resolve(r.get("supplier_country")),
                country_name=r.get("supplier_country"), source_supplier_id=str(r["supplier_id"]) if r.get("supplier_id") else None,
                role="consortium_member" if consortium else "sole_awardee",
                amount=r.get("supplier_contract_amount_usd"), currency="USD",
                amount_basis="split_equally_per_member" if consortium else "contract_value"))
        amounts = [s.amount for s in suppliers if s.amount is not None]
        flags = ["jv_value_split_equally_by_publisher"] if consortium else []
        signed = parse_date(first.get("contract_signing_date"))
        return [AwardRecord(
            source_record_id=item.source_record_id, title=clean(first.get("contract_description")) or f"Contract {item.payload['contract_number']}",
            description=clean(first.get("contract_description")),
            reference_number=clean(first.get("borrower_contract_reference_number")),
            external_contract_number=str(item.payload["contract_number"]),
            external_project_id=clean(first.get("project_id")), project_name=clean(first.get("project_name")),
            funding_org_code="WB", country_code=country, location=first.get("borrower_country"),
            procurement_method=first.get("procurement_method"), procurement_category=first.get("procurement_category"),
            award_date=signed, contract_signing_date=signed,
            amount=round(sum(amounts), 2) if amounts else None, currency="USD" if amounts else None,
            amount_basis="contract_value" if amounts else "unknown", status="active",
            source_url="https://financesone.worldbank.org/d/DS00005", notice_url=item.source_url,
            suppliers=suppliers, contracts=[ContractRef(source_contract_id=str(item.payload["contract_number"]),
                                                        description=clean(first.get("contract_description")),
                                                        date_signed=signed, amount=round(sum(amounts), 2) if amounts else None,
                                                        currency="USD" if amounts else None)],
            data_quality_flags=flags)]
