"""PPRA (Pakistan federal) e-Publish & Monitoring System: public active tenders.

The public page https://epms.ppra.gov.pk/public/tenders/active-tenders lists every
currently advertised federal tender and accepts a `keyword` filter. NIKSOL bids
solar work only, so the connector searches the solar keywords and keeps the union.
Each row gives the PPRA tender number (TS…), title, organisation, city, category,
advertised date and closing date/time (Pakistan time).
"""
from __future__ import annotations

from datetime import datetime
import re

from bs4 import BeautifulSoup

from ..models import Page, RawItem, TenderRecord
from ..normalize import clean, local_deadline, parse_datetime
from .base import Connector

BASE = "https://epms.ppra.gov.pk"
LIST_URL = BASE + "/public/tenders/active-tenders"
KEYWORDS = ["solar", "photovoltaic", "PV", "battery", "batteries", "inverter", "net metering", "BESS", "renewable"]
TZ = "Asia/Karachi"


def _text(el) -> str:
    return clean(el.get_text(" ", strip=True)) if el else ""


def parse_listing(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "lxml")
    out = []
    for main in soup.select("tr.cb-rt-main"):
        rec: dict = {}
        no = main.select_one("td[data-label='Tender No'] strong")
        rec["tender_no"] = _text(no)
        details = main.select_one("td[data-label='Tender Details']")
        if details:
            strong, small = details.select_one("strong"), details.select_one("small")
            rec["heading"] = _text(strong)
            rec["description"] = _text(small)
        rec["status"] = _text(main.select_one("td[data-label='Status']"))
        rec["advertised"] = _text(main.select_one("td[data-label='Advertised']"))
        closing = main.select_one("td[data-label='Closing']")
        if closing:
            rec["closing_date"] = _text(closing.select_one("strong"))
            rec["closing_time"] = _text(closing.select_one("small"))
        link = main.select_one("a[href*='/tender-details/']")
        rec["detail_url"] = (BASE + link["href"]) if link and link["href"].startswith("/") else (link["href"] if link else None)
        detail = main.find_next_sibling("tr")
        if detail is not None and "cb-rt-detail" in (detail.get("class") or []):
            for cell in detail.select(".cb-rt-grid > div"):
                label = _text(cell.select_one(".cb-rt-dl")).lower()
                value = cell.select_one(".cb-rt-dv")
                if label == "organization" and value:
                    parts = [_text(x) for x in value.select("strong, span.d-block, small")]
                    rec["ministry"], rec["entity"], rec["city"] = (parts + [None, None, None])[:3]
                elif label:
                    rec[label.replace(" ", "_")] = _text(value)
        if rec.get("tender_no"):
            out.append(rec)
    return out


def _date(s: str | None) -> datetime | None:
    try:
        return datetime.strptime(s, "%b %d, %Y") if s else None
    except ValueError:
        return parse_datetime(s)


class PpraActiveTenders(Connector):
    key = "ppra_pk_active_tenders"
    version = "1.0.0"

    def fetch(self, checkpoint: dict):
        seen: dict[str, dict] = {}
        for kw in self.cfg("keywords", KEYWORDS):
            html = self.ctx.http.get(LIST_URL, params={"keyword": kw}, expect="text")
            for rec in parse_listing(html):
                rec.setdefault("matched_keywords", [])
                seen.setdefault(rec["tender_no"], rec)["matched_keywords"].append(kw)
        items = [RawItem(source_record_id=no, record_type="tender_notice", payload=r,
                         source_url=r.get("detail_url") or LIST_URL,
                         published_at=_date(r.get("advertised")))
                 for no, r in seen.items()]
        yield Page(items=items, label=f"{len(items)} active tenders matching solar keywords")

    def normalize(self, item: RawItem):
        r = item.payload
        heading = r.get("heading") or ""
        desc = r.get("description") or None
        # The heading is the full notice title; the second line is often a truncated or generic summary.
        title = heading or desc or ""
        deadline, date_only = (None, False)
        closing_day = _date(r.get("closing_date"))
        if closing_day:
            hhmm = None
            m = re.match(r"(\d{1,2}):(\d{2})\s*([AP]M)", r.get("closing_time") or "", re.I)
            if m:
                h = int(m.group(1)) % 12 + (12 if m.group(3).upper() == "PM" else 0)
                hhmm = f"{h:02d}:{m.group(2)}"
            deadline, date_only = local_deadline(closing_day.date().isoformat(), hhmm, TZ)
        published = _date(r.get("advertised"))
        kind = "invitation_for_bids"
        tt = (r.get("tender_type") or "").lower()
        if "expression" in tt or "eoi" in tt:
            kind = "request_for_expression_of_interest"
        elif "prequal" in tt:
            kind = "prequalification"
        lifecycle = "cancelled" if "cancel" in (r.get("status") or "").lower() else "published"
        return [TenderRecord(
            source_record_id=item.source_record_id, title=clean(title, 500) or item.source_record_id,
            description=desc if desc and desc != title and not desc.endswith("...") else None,
            reference_number=item.source_record_id, notice_type_raw=r.get("tender_type"), notice_kind=kind,
            source_status=r.get("status"), lifecycle_status=lifecycle, country_code="PK",
            location=r.get("city"), procuring_entity=r.get("entity") or r.get("ministry"),
            procurement_category=r.get("procurement_category"),
            bidding_scope="national" if (r.get("tender_nature") or "").lower() == "local" else "international" if r.get("tender_nature") else "unknown",
            published_at=published, deadline_at=deadline, deadline_raw=" ".join(x for x in [r.get("closing_date"), r.get("closing_time")] if x) or None,
            deadline_timezone=TZ if deadline else None, deadline_is_date_only=date_only,
            source_url=item.source_url,
            source_codes=[c for c in [r.get("sector"), r.get("procurement_category")] if c],
        )]
