"""AIIB project procurement listing.

The official list page renders a JavaScript data file
(`ppo-data-all.js`) containing every notice, procurement plan and contract
award. robots.txt permits this path. Each entry has short keys:
id=publication date, cd=closing date, mb=member country, pj=project,
ds=description, cr=contractor, sd=signing date / status text, pc=contract
price, st=sector, ct=category, tp=notice type, dc=document link.
"""
from __future__ import annotations

import hashlib
import re

from ..models import AwardRecord, DocumentRef, Page, PlanRecord, RawItem, SupplierRef, TenderRecord
from ..normalize import clean, parse_date, parse_datetime, parse_money
from .base import Connector

DATA_URL = "https://www.aiib.org/en/opportunities/business/project-procurement/_common/ppo-data-all.js"
LIST_URL = "https://www.aiib.org/en/opportunities/business/project-procurement/list.html"
_PAIR = re.compile(r'(\w+)\s*:\s*"((?:[^"\\]|\\.)*)"')
KIND = [
    ("general procurement notice", "general_procurement_notice"),
    ("early market engagement", "general_procurement_notice"),
    ("market engagement", "general_procurement_notice"),
    ("advance contracting", "general_procurement_notice"),
    ("expressions of interest", "request_for_expression_of_interest"),
    ("request for tender", "invitation_for_bids"),
    ("specific procurement notice", "specific_procurement_notice"),
    ("expression of interest", "request_for_expression_of_interest"),
    ("prequalification", "prequalification"),
    ("request for proposal", "request_for_proposal"),
    ("invitation for", "invitation_for_bids"),
    ("request for bid", "invitation_for_bids"),
]


def parse_js_objects(js: str) -> list[dict]:
    """Split a JS array literal of flat objects without evaluating it."""
    out, depth, start, in_str, esc = [], 0, None, False, False
    for i, ch in enumerate(js):
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch == "{":
            if depth == 0:
                start = i
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0 and start is not None:
                body = js[start + 1:i]
                out.append({k: v.replace('\\"', '"') for k, v in _PAIR.findall(body)})
                start = None
    return out


def record_id(e: dict) -> str:
    basis = e.get("dc") or "|".join(e.get(k, "") for k in ("id", "mb", "pj", "tp", "ds", "cr"))
    return "AIIB-" + hashlib.sha1(basis.encode()).hexdigest()[:16]


class AiibProjectProcurement(Connector):
    key = "aiib_project_procurement"
    version = "1.0.0"

    def fetch(self, checkpoint: dict):
        js = self.ctx.http.get(DATA_URL, expect="text")
        entries = parse_js_objects(js)
        if not entries:
            raise ValueError("AIIB data file parsed to zero entries (format change?)")
        items, seen = [], set()
        for e in entries:
            rid = record_id(e)
            if rid in seen:
                continue
            seen.add(rid)
            rtype = {"Contract Awards": "award", "Procurement Plan": "plan"}.get(e.get("ct", ""), "tender_notice")
            items.append(RawItem(source_record_id=rid, record_type=rtype, payload=e,
                                 source_url=("https://www.aiib.org" + e["dc"]) if e.get("dc", "").startswith("/") else (e.get("dc") or LIST_URL),
                                 published_at=parse_datetime(e.get("id"))))
        if self.ctx.mode == "test":
            items = items[:50]
        for start in range(0, len(items), 500):
            yield Page(items=items[start:start + 500], label=f"entries {start}/{len(items)}")

    def normalize(self, item: RawItem):
        e = item.payload
        country = self.ctx.countries.resolve(e.get("mb"))
        url = item.source_url
        published = parse_datetime(e.get("id"))
        project = clean(e.get("pj"))
        if item.record_type == "plan":
            return [PlanRecord(source_record_id=item.source_record_id, title=f"Procurement Plan — {project}",
                               country_code=country, project_name=project, funding_org_code="AIIB", sector=e.get("st"),
                               published_at=published, document_url=url, source_url=LIST_URL)]
        if item.record_type == "award":
            amount, currency = parse_money(e.get("pc"))
            names = [clean(n) for n in re.split(r";|\n", e.get("cr") or "") if clean(n)]
            suppliers = [SupplierRef(name=n, role="sole_awardee" if len(names) == 1 else "unknown") for n in names]
            flags = [] if suppliers else ["awardee_not_published"]
            if e.get("pc") and not amount:
                flags.append("contract_value_unparsed")
            return [AwardRecord(
                source_record_id=item.source_record_id, title=clean(e.get("ds")) or f"{e.get('tp')} — {project}",
                description=clean(e.get("ds")), project_name=project, funding_org_code="AIIB", country_code=country,
                location=e.get("mb"), award_date=published.date() if published else None,
                contract_signing_date=parse_date(e.get("sd")), amount=amount, currency=currency,
                amount_basis="contract_value" if amount else "unknown", status="active", source_url=LIST_URL,
                notice_url=url, suppliers=suppliers, data_quality_flags=flags,
                source_confidence="high" if suppliers else "medium")]
        tp = (e.get("tp") or "").lower()
        kind = next((k for needle, k in KIND if needle in tp), "other")
        lifecycle = "published"
        if "cancel" in tp:
            lifecycle = "cancelled"
        elif any(w in tp for w in ("addend", "extension", "amendment", "corrigendum", "supplemental", "clarification")):
            lifecycle = "amended"
        deadline = parse_datetime(e.get("cd"))
        tz = self.ctx.countries.timezone(country)
        date_only = bool(deadline)
        if deadline:  # AIIB closing dates are date-only; treat as end of local day
            from ..normalize import local_deadline
            deadline, date_only = local_deadline(e.get("cd"), None, tz)
        title = f"{e.get('tp') or 'Notice'}: {clean(e.get('ds')) or project}"
        return [TenderRecord(
            source_record_id=item.source_record_id, title=title, description=clean(e.get("ds")),
            project_name=project, funding_org_code="AIIB", notice_type_raw=e.get("tp"), notice_kind=kind,
            lifecycle_status=lifecycle, country_code=country, location=e.get("mb"),
            published_at=published, deadline_at=deadline, deadline_raw=e.get("cd") or None,
            deadline_timezone=tz if deadline else None, deadline_is_date_only=date_only, source_url=url,
            source_codes=[c for c in [e.get("st"), e.get("ct")] if c],
            documents=[DocumentRef(title=title, url=url, format=url.rsplit(".", 1)[-1].lower() if url and "." in url[-6:] else None,
                                   published_at=published)] if url and url != LIST_URL else [],
        )]
