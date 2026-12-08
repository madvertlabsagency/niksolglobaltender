"""Reusable Open Contracting Data Standard (OCDS) adapter + publisher connectors.

`release_to_records` converts one OCDS release (or compiled release) into a
TenderRecord plus one AwardRecord per award. It tolerates publisher quirks:
case variations in keys (South Africa bulk files use 'Name', 'Releases'),
empty tender.status, reference-number titles, and inconsistent award values.
"""
from __future__ import annotations

import re
from datetime import date, timedelta

from ..models import AwardRecord, ContractRef, DocumentRef, Page, RawItem, SupplierRef, TenderRecord
from ..normalize import clean, looks_like_reference, parse_date, parse_datetime
from .base import Connector

METHOD_KIND = [
    (re.compile(r"quotation|rfq", re.I), "request_for_quotation"),
    (re.compile(r"proposal|rfp", re.I), "request_for_proposal"),
    (re.compile(r"expression of interest|eoi", re.I), "request_for_expression_of_interest"),
    (re.compile(r"information|rfi", re.I), "request_for_information"),
    (re.compile(r"prequalif", re.I), "prequalification"),
    (re.compile(r"bid|tender", re.I), "invitation_for_bids"),
]
TENDER_STATUS = {"cancelled": "cancelled", "withdrawn": "cancelled", "unsuccessful": "cancelled",
                 "complete": "awarded", "planned": "upcoming", "planning": "upcoming", "active": "published"}
AWARD_STATUS = {"active": "active", "pending": "pending", "cancelled": "cancelled", "unsuccessful": "unsuccessful"}


def g(obj, key, default=None):
    """Case-insensitive key lookup for OCDS objects."""
    if not isinstance(obj, dict):
        return default
    if key in obj:
        return obj[key]
    lk = key.lower()
    for k, v in obj.items():
        if k.lower() == lk:
            return v
    return default


def _value(v) -> tuple[float | None, str | None]:
    if not isinstance(v, dict):
        return None, None
    amt = g(v, "amount")
    try:
        amt = float(amt) if amt not in (None, "") else None
    except (TypeError, ValueError):
        amt = None
    return (amt if amt and amt > 0 else None), (g(v, "currency") or None)


def release_to_records(rel: dict, *, countries, default_country: str | None, funding_org_code: str | None,
                       release_url: str | None) -> list:
    ocid = g(rel, "ocid")
    tender = g(rel, "tender") or {}
    buyer = g(rel, "buyer") or {}
    pe = g(tender, "procuringEntity") or buyer or {}
    period = g(tender, "tenderPeriod") or {}
    title_raw = clean(g(tender, "title"))
    desc = clean(g(tender, "description"), 60000)
    reference = clean(g(tender, "id"))
    title = title_raw
    if looks_like_reference(title_raw) and desc:
        reference = title_raw or reference
        title = clean(desc, 220)
    method_details = g(tender, "procurementMethodDetails") or g(tender, "procurementMethod")
    kind = "other"
    for rx, k in METHOD_KIND:
        if method_details and rx.search(method_details):
            kind = k
            break
    if kind == "other" and g(tender, "tenderPeriod"):
        kind = "invitation_for_bids"
    status = TENDER_STATUS.get((g(tender, "status") or "").lower(), "published")
    if g(rel, "awards") and status == "published":
        status = "awarded"
    amt, cur = _value(g(tender, "value"))
    docs = []
    for d in g(tender, "documents") or []:
        docs.append(DocumentRef(
            title=clean(g(d, "title")) or "Document", url=g(d, "url"), document_type=g(d, "documentType"),
            format=g(d, "format"), language=g(d, "language"), published_at=parse_datetime(g(d, "datePublished")),
            modified_at=parse_datetime(g(d, "dateModified")), source_document_id=g(d, "id"),
            description=clean(g(d, "description"))))
    country = default_country
    addr = g(pe, "address") or {}
    if g(addr, "countryName"):
        country = countries.resolve(g(addr, "countryName")) or country
    deadline = parse_datetime(g(period, "endDate"))
    categories = [g(tender, "mainProcurementCategory")] + list(g(tender, "additionalProcurementCategories") or [])
    categories = [c for c in categories if c]
    out: list = []
    if tender:
        out.append(TenderRecord(
            source_record_id=ocid, ocid=ocid, title=title or reference or ocid, description=desc,
            reference_number=reference, funding_org_code=funding_org_code, notice_type_raw=method_details,
            notice_kind=kind, source_status=g(tender, "status") or None, lifecycle_status=status,
            country_code=country, procuring_entity=clean(g(pe, "name")),
            procuring_entity_ids={"ocds_id": str(g(pe, "id"))} if g(pe, "id") else {},
            procurement_method=method_details, procurement_method_code=g(tender, "procurementMethod"),
            procurement_category=categories[0] if categories else None,
            estimated_value=amt, currency=cur,
            published_at=parse_datetime(g(period, "startDate")) or parse_datetime(g(rel, "date")),
            deadline_at=deadline, deadline_raw=g(period, "endDate"),
            deadline_timezone="UTC (as published)" if deadline else None,
            source_url=release_url, documents=docs,
            source_codes=[str(c) for c in categories],
        ))
    contracts_by_award: dict[str, list] = {}
    for c in g(rel, "contracts") or []:
        contracts_by_award.setdefault(str(g(c, "awardID")), []).append(c)
    parties = {str(g(p, "id")): p for p in g(rel, "parties") or []}
    for a in g(rel, "awards") or []:
        aid = str(g(a, "id"))
        a_amt, a_cur = _value(g(a, "value"))
        flags: list[str] = []
        contracts = []
        for c in contracts_by_award.get(aid, []):
            c_amt, c_cur = _value(g(c, "value"))
            per = g(c, "period") or {}
            contracts.append(ContractRef(
                source_contract_id=str(g(c, "id")), title=clean(g(c, "title")), description=clean(g(c, "description")),
                status=g(c, "status"), period_start=parse_date(g(per, "startDate")), period_end=parse_date(g(per, "endDate")),
                date_signed=parse_date(g(c, "dateSigned")), amount=c_amt, currency=c_cur,
                documents=[{"title": g(d, "title"), "url": g(d, "url"), "id": g(d, "id")} for d in g(c, "documents") or []]))
            if a_amt and c_amt and max(a_amt, c_amt) / min(a_amt, c_amt) >= 10:
                flags.append("award_contract_value_mismatch")
        suppliers = []
        for s in g(a, "suppliers") or []:
            name = clean(g(s, "name"))
            if not name:
                continue
            sid = g(s, "id") or g(s, "SupplierID")
            party = parties.get(str(sid)) if sid else None
            s_country = None
            if party and g(g(party, "address") or {}, "countryName"):
                s_country = countries.resolve(g(g(party, "address"), "countryName"))
            suppliers.append(SupplierRef(name=name, source_supplier_id=str(sid) if sid not in (None, 0, "0") else None,
                                         country_code=s_country, role="unknown"))
        if len(suppliers) == 1:
            suppliers[0].role = "sole_awardee"
        scope = clean(g(a, "description"))
        if scope and len(scope) < 8 and contracts and contracts[0].description:
            scope = contracts[0].description  # e.g. ZA award description "EME" (B-BBEE level), not scope
        signed = next((c.date_signed for c in contracts if c.date_signed), None)
        out.append(AwardRecord(
            source_record_id=f"{ocid}:{aid}", ocid=ocid, title=title or clean(g(a, "title")) or ocid,
            description=scope if scope and len(scope) >= 8 else (contracts[0].description if contracts else desc),
            reference_number=reference, funding_org_code=funding_org_code, country_code=country,
            procuring_entity=clean(g(pe, "name")), procurement_method=method_details,
            procurement_category=categories[0] if categories else None,
            award_date=parse_date(g(a, "date")) or signed, contract_signing_date=signed,
            expected_completion_date=next((c.period_end for c in contracts if c.period_end), None),
            amount=a_amt, currency=a_cur, amount_basis="award_value" if a_amt else "unknown",
            status=AWARD_STATUS.get((g(a, "status") or "").lower(), "unknown"), source_url=release_url,
            suppliers=suppliers, contracts=contracts,
            source_confidence="medium" if flags else "high", data_quality_flags=flags))
    return out


# ---------------------------------------------------------------------------
class SouthAfricaEtendersApi(Connector):
    """National Treasury eTenders OCDS API (PDDL)."""
    key = "za_etenders_ocds"
    version = "1.0.0"
    BASE = "https://ocds-api.etenders.gov.za/api/OCDSReleases"

    def fetch(self, checkpoint: dict):
        """Query one day at a time: wide date windows make the API return HTTP 500."""
        size = int(self.cfg("page_size", 100))
        overlap = int(self.cfg("overlap_days", 2))
        today = self.ctx.now.date()
        if self.ctx.mode == "backfill" or not checkpoint.get("watermark"):
            start = today - timedelta(days=int(self.cfg("lookback_days", self.cfg("initial_lookback_days", 30))))
        else:
            start = date.fromisoformat(checkpoint["watermark"]) - timedelta(days=overlap)
        self._end = today
        day = start
        while day <= today:
            nxt = day + timedelta(days=1)
            for page_no in range(1, int(self.cfg("max_pages_per_day", 60)) + 1):
                errors: list[dict] = []
                rels = self._range(day, nxt, (page_no - 1) * size, size, errors)
                items = [RawItem(source_record_id=g(r, "ocid"), record_type="release", payload=r,
                                 source_url=f"{self.BASE}/release/{g(r, 'ocid')}", published_at=parse_datetime(g(r, "date")))
                         for r in rels if g(r, "ocid")]
                served = len(rels) + sum(e["count"] for e in errors)
                last_page = served < size or self.ctx.mode == "test"
                # only advance the watermark once a whole day has been committed
                cp = {**checkpoint, "watermark": day.isoformat()} if last_page and self.ctx.mode != "test" and day < today else None
                yield Page(items=items, checkpoint=cp, label=f"{day} page {page_no}", fetch_errors=errors)
                if last_page:
                    break
            if self.ctx.mode == "test":
                return
            day = nxt

    SPLITS = {100: 50, 50: 25, 25: 5, 5: 1}

    def _range(self, day, nxt, offset: int, size: int, errors: list[dict]) -> list:
        """Fetch [offset, offset+size). Records that make the API fail (deterministic HTTP 500)
        are isolated by bisection and reported as gaps instead of blocking the whole day."""
        from ..http import HttpFetchError
        try:
            data = self.ctx.http.get(self.BASE, params={"PageNumber": offset // size + 1, "PageSize": size,
                                                        "dateFrom": day.isoformat(), "dateTo": nxt.isoformat()},
                                     retries=2 if size == int(self.cfg("page_size", 100)) else 1)
            return g(data, "releases") or []
        except HttpFetchError as exc:
            if exc.status not in (500, None) or size not in self.SPLITS and size != 1:
                raise
            if size == 1:
                errors.append({"key": f"{day}#{offset}", "count": 1, "error": f"source API error for record at offset {offset}: {exc}"})
                return []
            sub = self.SPLITS.get(size, 1)
            out = []
            for o in range(offset, offset + size, sub):
                part = self._range(day, nxt, o, sub, errors)
                out.extend(part)
                if len(part) < sub and not any(e["key"] == f"{day}#{o}" for e in errors) and sub > 1 and not errors:
                    break  # reached the end of the day's records
            return out

    def final_checkpoint(self, checkpoint: dict):
        if self.ctx.mode == "test":
            return None
        return {**checkpoint, "watermark": self._end.isoformat()}

    def normalize(self, item: RawItem):
        return release_to_records(item.payload, countries=self.ctx.countries, default_country="ZA",
                                  funding_org_code="GOV-ZA", release_url=item.source_url)


class SouthAfricaEtendersBulk(Connector):
    """Monthly OCDS JSON files published on data.etenders.gov.za (PDDL)."""
    key = "za_etenders_bulk"
    version = "1.0.0"
    BASE = "https://data.etenders.gov.za"

    def fetch(self, checkpoint: dict):
        listing = self.ctx.http.get(f"{self.BASE}/Home/GetFiles", params={"sEcho": 1, "iDisplayStart": 0, "iDisplayLength": 48})
        files = []
        for row in g(listing, "aaData") or []:
            m = re.search(r"fileName=([0-9]{8}\.json)", g(row, "downloadLink") or "")
            if m:
                files.append((g(row, "monthName"), m.group(1)))
        months = int(self.cfg("months_back", 3)) if self.ctx.mode != "backfill" else int(self.cfg("backfill_months", 12))
        done = set(checkpoint.get("files_done") or [])
        selected = files[:months] if self.ctx.mode != "test" else files[:1]
        self._done = set(done)
        for month, fname in selected:
            pkg = self.ctx.http.get(f"{self.BASE}/Home/DownloadFile/", params={"fileName": fname})
            rels = g(pkg, "releases") or []
            url = f"{self.BASE}/Home/DownloadFile/?fileName={fname}"
            items = [RawItem(source_record_id=g(r, "ocid"), record_type="release", payload=r, source_url=url,
                             published_at=parse_datetime(g(r, "date"))) for r in rels if g(r, "ocid")]
            self._done.add(fname)
            for start in range(0, len(items), 500):
                yield Page(items=items[start:start + 500], label=f"{month} {fname} {start}/{len(items)}")
                if self.ctx.mode == "test":
                    return

    def final_checkpoint(self, checkpoint: dict):
        if self.ctx.mode == "test":
            return None
        return {**checkpoint, "files_done": sorted(getattr(self, "_done", set()))[-48:]}

    def normalize(self, item: RawItem):
        url = f"https://ocds-api.etenders.gov.za/api/OCDSReleases/release/{item.source_record_id}"
        return release_to_records(item.payload, countries=self.ctx.countries, default_country="ZA",
                                  funding_org_code="GOV-ZA", release_url=url)


class GenericOcdsApi(Connector):
    """Offset/limit OCDS release-package API (e.g. Tanzania NeST). Enabled per source once verified."""
    key = "ocds_generic"
    version = "0.9.0"

    def fetch(self, checkpoint: dict):
        endpoint = self.ctx.source.get("api_endpoint")
        size = int(self.cfg("page_size", 100))
        since = checkpoint.get("watermark")
        newest = since
        for page_no in range(int(self.cfg("max_pages", 200))):
            params = {"offset": page_no * size, "limit": size}
            if since:
                params["since"] = since
            data = self.ctx.http.get(endpoint, params=params)
            rels = g(data, "releases") or []
            items = []
            for r in rels:
                d = g(r, "date")
                if d and (newest is None or d > newest):
                    newest = d
                items.append(RawItem(source_record_id=g(r, "ocid"), record_type="release", payload=r,
                                     source_url=endpoint + f"?ocid={g(r, 'ocid')}", published_at=parse_datetime(d)))
            self._newest = newest
            yield Page(items=items, label=f"offset {page_no * size}")
            if len(rels) < size or self.ctx.mode == "test":
                break

    def final_checkpoint(self, checkpoint):
        if self.ctx.mode == "test" or not getattr(self, "_newest", None):
            return None
        return {**checkpoint, "watermark": self._newest}

    def normalize(self, item: RawItem):
        return release_to_records(item.payload, countries=self.ctx.countries,
                                  default_country=(self.ctx.source.get("country_code") or None),
                                  funding_org_code=self.cfg("funding_org_code"), release_url=item.source_url)
