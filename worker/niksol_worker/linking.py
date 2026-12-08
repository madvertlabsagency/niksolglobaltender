"""Award ↔ tender linking and cross-source award corroboration.

Order of evidence (strongest first):
  1. Same OCDS contracting process id (ocid)                → confirmed, 1.00
  2. Same official reference number + same country, and
     same project id or same funder                         → confirmed, 0.95
     same reference + country only                          → probable, 0.85
  3. Same project id + country, similar title (≥ 88), tender
     published before the award                            → probable 0.70, or
     needs_review when the award is high-impact (≥ USD 1M or unknown value)
Nothing is linked on name similarity alone. Rejected links are never re-linked.
"""
from __future__ import annotations

from rapidfuzz import fuzz


def link_awards(conn, award_ids: list[str] | None = None, limit: int = 20000) -> dict:
    stats = {"ocid": 0, "reference": 0, "fuzzy": 0, "needs_review": 0, "tenders_marked_awarded": 0}
    where = "a.tender_id is null and coalesce(a.tender_link_status,'') <> 'rejected'"
    params: list = []
    if award_ids is not None:
        if not award_ids:
            return stats
        where += " and a.id = any(%s::uuid[])"
        params.append(award_ids)
    awards = conn.execute(
        f"""select a.id, a.ocid, a.reference_number, a.country_code, a.external_project_id, a.funding_organization_id,
                   a.title, coalesce(a.award_date, a.contract_signing_date), public.convert_to_usd(a.amount, a.currency)
            from public.contract_awards a where {where} limit {int(limit)}""", params).fetchall()
    for aid, ocid, ref, country, proj, funder, title, adate, usd in awards:
        link = None
        if ocid:
            t = conn.execute("select id from public.tenders where ocid=%s and duplicate_of is null limit 1", (ocid,)).fetchone()
            if t:
                link = (t[0], "ocid", 1.0, "confirmed")
                stats["ocid"] += 1
        if not link and ref and len(ref.strip()) >= 5:
            rows = conn.execute(
                """select id, external_project_id, funding_organization_id from public.tenders
                   where lower(reference_number) = lower(%s) and coalesce(country_code,'--') = coalesce(%s,'--')
                     and notice_kind <> 'contract_award_notice' and duplicate_of is null
                   order by published_at desc nulls last limit 5""", (ref.strip(), country)).fetchall()
            if rows:
                strong = [r for r in rows if (proj and r[1] == proj) or (funder and r[2] == funder)]
                if strong:
                    link = (strong[0][0], "reference_number", 0.95, "confirmed")
                else:
                    link = (rows[0][0], "reference_number", 0.85, "probable")
                stats["reference"] += 1
        if not link and proj and country and title:
            cands = conn.execute(
                """select id, title, published_at from public.tenders
                   where external_project_id=%s and country_code=%s and notice_kind <> 'contract_award_notice'
                     and duplicate_of is null and (%s::date is null or published_at is null or published_at::date <= %s::date)
                   limit 200""", (proj, country, adate, adate)).fetchall()
            best = max(((fuzz.token_set_ratio(title.lower(), (c[1] or "").lower()), c) for c in cands), default=None,
                       key=lambda x: x[0])
            if best and best[0] >= 88:
                high_impact = usd is None or usd >= 1_000_000
                status = "needs_review" if high_impact else "probable"
                link = (best[1][0], "fuzzy", 0.70, status)
                stats["fuzzy"] += 1
                if status == "needs_review":
                    stats["needs_review"] += 1
        if link:
            tid, method, conf, status = link
            conn.execute(
                """update public.contract_awards set tender_id=%s, tender_link_method=%s, tender_link_confidence=%s, tender_link_status=%s
                   where id=%s""", (tid if status != "needs_review" else tid, method, conf, status, aid))
            if status == "confirmed":
                n = conn.execute(
                    """update public.tenders set lifecycle_status='awarded', last_changed_at=now()
                       where id=%s and lifecycle_status not in ('awarded','cancelled')""", (tid,)).rowcount
                stats["tenders_marked_awarded"] += n
    return stats


def corroborate_awards(conn) -> int:
    """Mark Finances One rows that duplicate a World Bank award notice (same reference, country, and a shared supplier)."""
    return conn.execute(
        """update public.contract_awards d set duplicate_of = n.id,
                  duplicate_reason = 'Same contract reported in World Bank award notice ' || n.source_record_id
           from public.contract_awards n
           join public.procurement_sources ns on ns.id = n.source_id and ns.key = 'worldbank_notices'
           where d.duplicate_of is null and d.id <> n.id
             and d.source_id = (select id from public.procurement_sources where key = 'worldbank_awards')
             and d.reference_number is not null and lower(d.reference_number) = lower(n.reference_number)
             and d.country_code = n.country_code
             and exists (select 1 from public.contract_award_suppliers s1 join public.contract_award_suppliers s2
                           on s1.contractor_id = s2.contractor_id
                         where s1.award_id = d.id and s2.award_id = n.id)""").rowcount
