"""Persistence of raw evidence and normalised records.

All writes for one page happen inside the caller's transaction. Upserts are
idempotent: re-ingesting an unchanged record only refreshes last_seen_at.
"""
from __future__ import annotations

import dataclasses
import json
from datetime import date, datetime, timezone

from psycopg.types.json import Jsonb

from .models import AwardRecord, PlanRecord, RawItem, TenderRecord
from .normalize import Classification, canonical_hash

TENDER_FIELDS = [
    "ocid", "reference_number", "external_project_id", "title", "description", "title_original",
    "description_original", "original_language", "notice_type_raw", "notice_kind", "source_status",
    "lifecycle_status", "country_code", "location", "procurement_method", "procurement_method_code",
    "procurement_category", "bidding_scope", "estimated_value", "currency", "published_at", "deadline_at",
    "deadline_raw", "deadline_timezone", "deadline_is_date_only", "opening_at", "source_url", "contact",
    "cpv_codes", "source_codes",
]
TRACKED_CHANGES = ["title", "description", "deadline_at", "lifecycle_status", "estimated_value", "reference_number",
                   "procurement_method", "source_status"]


def _jsonable(v):
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    return v


class Store:
    def __init__(self, conn, source: dict, run_id: str, entity_conn=None):
        self.conn = conn
        # Shared entities are created on a separate autocommit connection so that
        # concurrent syncs never deadlock on long page transactions.
        self.econn = entity_conn or conn
        self.source = source
        self.source_id = source["id"]
        self.run_id = run_id
        self._funders: dict[str, str] = dict(conn.execute("select code, id::text from public.funding_organizations").fetchall())
        self.new_tender_ids: list[str] = []
        self.changed_tender_ids: list[str] = []
        self.new_award_ids: list[str] = []

    # -- raw evidence -----------------------------------------------------
    def save_raw(self, item: RawItem, fingerprint: str | None) -> int:
        h = canonical_hash(item.payload)
        row = self.conn.execute(
            """insert into public.raw_source_records
                 (source_id, source_record_id, record_type, content_hash, payload, source_url, source_published_at,
                  sync_run_id, schema_fingerprint)
               values (%s,%s,%s,%s,%s,%s,%s,%s,%s)
               on conflict (source_id, source_record_id, content_hash) do nothing returning id""",
            (self.source_id, item.source_record_id, item.record_type, h, Jsonb(item.payload), item.source_url,
             item.published_at, self.run_id, fingerprint)).fetchone()
        if row:
            return row[0]
        return self.conn.execute(
            "select id from public.raw_source_records where source_id=%s and source_record_id=%s and content_hash=%s",
            (self.source_id, item.source_record_id, h)).fetchone()[0]

    # -- entities ---------------------------------------------------------
    def funder_id(self, code: str | None) -> str | None:
        return self._funders.get(code) if code else None

    def procuring_entity(self, name: str | None, country: str | None, ids: dict | None = None) -> str | None:
        if not name:
            return None
        q = """select id from public.procuring_entities
               where normalized_name = public.normalize_org_name(%s) and coalesce(country_code,'--') = coalesce(%s,'--')"""
        row = self.econn.execute(q, (name, country)).fetchone()
        if row:
            return row[0]
        if not self.econn.execute("select public.normalize_org_name(%s)", (name,)).fetchone()[0]:
            return None
        self.econn.execute(
            "insert into public.procuring_entities (name, country_code, source_identifiers) values (%s,%s,%s) on conflict do nothing",
            (name, country, Jsonb({self.source["key"]: ids} if ids else {})))
        return self.econn.execute(q, (name, country)).fetchone()[0]

    def project(self, ext_id: str | None, name: str | None, country: str | None, funder: str | None) -> str | None:
        if not ext_id:
            return None
        fid = self.funder_id(funder)
        q = """select id from public.procurement_projects
               where coalesce(funding_organization_id,'00000000-0000-0000-0000-000000000000'::uuid)
                     = coalesce(%s::uuid,'00000000-0000-0000-0000-000000000000'::uuid) and external_project_id=%s"""
        row = self.econn.execute(q, (fid, ext_id)).fetchone()
        if row:
            return row[0]
        url = f"https://projects.worldbank.org/en/projects-operations/project-detail/{ext_id}" if funder == "WB" else None
        self.econn.execute(
            """insert into public.procurement_projects (source_id, funding_organization_id, external_project_id, name, country_code, source_url)
               values (%s,%s,%s,%s,%s,%s) on conflict do nothing""",
            (self.source_id, fid, ext_id, name or ext_id, country, url))
        return self.econn.execute(q, (fid, ext_id)).fetchone()[0]

    def contractor(self, name: str, country: str | None, country_raw: str | None, source_supplier_id: str | None) -> str | None:
        id_key = f"{self.source['key']}_supplier_id"
        if source_supplier_id:
            row = self.econn.execute(
                "select id from public.contractors where source_identifiers @> %s limit 1",
                (Jsonb({id_key: source_supplier_id}),)).fetchone()
            if row:
                self._alias(row[0], name, source_supplier_id)
                return row[0]
        q = """select id from public.contractors
               where normalized_name = public.normalize_org_name(%s) and coalesce(country_code,'--') = coalesce(%s,'--')"""
        row = self.econn.execute(q, (name, country)).fetchone()
        if not row:
            # alias match (same country) — exact normalised alias only, never fuzzy
            row = self.econn.execute(
                """select a.contractor_id from public.contractor_aliases a join public.contractors c on c.id=a.contractor_id
                   where a.normalized_alias = public.normalize_org_name(%s) and coalesce(c.country_code,'--') = coalesce(%s,'--') limit 1""",
                (name, country)).fetchone()
        if row:
            if source_supplier_id:
                self.econn.execute(
                    "update public.contractors set source_identifiers = source_identifiers || %s where id=%s and not (source_identifiers ? %s)",
                    (Jsonb({id_key: source_supplier_id}), row[0], id_key))
            self._alias(row[0], name, source_supplier_id)
            return row[0]
        if not self.econn.execute("select public.normalize_org_name(%s)", (name,)).fetchone()[0]:
            return None
        self.econn.execute(
            """insert into public.contractors (name, country_code, country_name_raw, source_identifiers)
               values (%s,%s,%s,%s) on conflict do nothing""",
            (name, country, country_raw, Jsonb({id_key: source_supplier_id} if source_supplier_id else {})))
        cid = self.econn.execute(q, (name, country)).fetchone()[0]
        self._alias(cid, name, source_supplier_id)
        return cid

    def _alias(self, contractor_id, alias, ident):
        self.econn.execute(
            """insert into public.contractor_aliases (contractor_id, alias, source_id, source_identifier)
               values (%s,%s,%s,%s) on conflict (contractor_id, alias) do nothing""",
            (contractor_id, alias, self.source_id, ident))

    # -- tenders ----------------------------------------------------------
    def upsert_tender(self, rec: TenderRecord, cls: Classification, raw_id: int) -> str:
        values = {f: getattr(rec, f) for f in TENDER_FIELDS}
        values["contact"] = Jsonb(rec.contact or {})
        classification = {**cls.as_json(), **rec.extra_classification}
        content = {k: _jsonable(getattr(rec, k)) for k in TENDER_FIELDS}
        content["documents"] = [d.url for d in rec.documents]
        h = canonical_hash(content)
        pe_id = self.procuring_entity(rec.procuring_entity, rec.country_code, rec.procuring_entity_ids)
        project_id = self.project(rec.external_project_id, rec.project_name, rec.country_code, rec.funding_org_code)
        dedup_key = None
        if rec.reference_number and len(rec.reference_number) >= 5:
            dedup_key = f"{(rec.country_code or '--')}|{rec.reference_number.strip().lower()}"
        existing = self.conn.execute(
            "select id, content_hash, version, " + ", ".join(TRACKED_CHANGES) +
            " from public.tenders where source_id=%s and source_record_id=%s for update",
            (self.source_id, rec.source_record_id)).fetchone()
        common = dict(values, procuring_entity_id=pe_id, project_id=project_id,
                      funding_organization_id=self.funder_id(rec.funding_org_code), industries=cls.industries,
                      relevance_score=cls.relevance, classification=Jsonb(classification), content_hash=h,
                      raw_record_id=raw_id, dedup_key=dedup_key)
        if not existing:
            cols = list(common.keys())
            tid = self.conn.execute(
                f"insert into public.tenders (source_id, source_record_id, {', '.join(cols)}) values (%s,%s,{', '.join(['%s'] * len(cols))}) returning id",
                (self.source_id, rec.source_record_id, *common.values())).fetchone()[0]
            self._version(tid, 1, "created", [], content, raw_id)
            self._documents(tid, rec)
            self._requirements(tid, rec)
            self.new_tender_ids.append(str(tid))
            return "new"
        tid, old_hash, version = existing[0], existing[1], existing[2]
        if old_hash == h:
            self.conn.execute(
                "update public.tenders set last_seen_at=now(), last_verified_at=now(), relevance_score=%s, industries=%s, classification=%s where id=%s",
                (cls.relevance, cls.industries, Jsonb(classification), tid))
            return "unchanged"
        old = dict(zip(TRACKED_CHANGES, existing[3:]))
        changed = [f for f in TRACKED_CHANGES if _jsonable(old[f]) != _jsonable(getattr(rec, f))]
        change_type = "updated"
        if old["deadline_at"] and rec.deadline_at and old["deadline_at"] != rec.deadline_at:
            change_type = "deadline_extended" if rec.deadline_at > old["deadline_at"] else "deadline_shortened"
            self.conn.execute(
                """insert into public.tender_amendments (tender_id, amendment_type, description, previous_deadline_at, new_deadline_at, source_url)
                   values (%s,%s,%s,%s,%s,%s)""",
                (tid, "deadline_extension" if change_type == "deadline_extended" else "deadline_change",
                 f"Submission deadline changed from {old['deadline_at']:%Y-%m-%d %H:%M} UTC to {rec.deadline_at:%Y-%m-%d %H:%M} UTC",
                 old["deadline_at"], rec.deadline_at, rec.source_url))
        if rec.lifecycle_status == "cancelled" and old["lifecycle_status"] != "cancelled":
            change_type = "cancelled"
            self.conn.execute(
                "insert into public.tender_amendments (tender_id, amendment_type, description, source_url) values (%s,'cancellation',%s,%s)",
                (tid, "Source reports the tender as cancelled", rec.source_url))
        elif changed and change_type == "updated" and {"title", "description"} & set(changed):
            change_type = "amended"
            if old["lifecycle_status"] in ("published", "open"):
                common["lifecycle_status"] = "amended"
        sets = ", ".join(f"{k}=%s" for k in common)
        self.conn.execute(
            f"update public.tenders set {sets}, version=version+1, last_seen_at=now(), last_verified_at=now(), last_changed_at=now() where id=%s",
            (*common.values(), tid))
        self._version(tid, version + 1, change_type, changed, content, raw_id)
        self._documents(tid, rec)
        self.changed_tender_ids.append(str(tid))
        return "updated"

    def _version(self, tid, version, change_type, changed, snapshot, raw_id):
        self.conn.execute(
            """insert into public.tender_versions (tender_id, version, change_type, changed_fields, snapshot, raw_record_id)
               values (%s,%s,%s,%s,%s,%s) on conflict (tender_id, version) do nothing""",
            (tid, version, change_type, changed, Jsonb(snapshot), raw_id))

    def _documents(self, tid, rec: TenderRecord):
        for d in rec.documents:
            if not d.url:
                continue
            self.conn.execute(
                """insert into public.tender_documents (tender_id, source_document_id, title, description, document_type, url, format, language, published_at, modified_at)
                   values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                   on conflict (tender_id, url) do update set title=excluded.title, modified_at=excluded.modified_at""",
                (tid, d.source_document_id, d.title[:500], d.description, d.document_type, d.url, d.format, d.language,
                 d.published_at, d.modified_at))

    def _requirements(self, tid, rec: TenderRecord):
        for r in rec.requirements:
            self.conn.execute(
                """insert into public.tender_requirements (tender_id, requirement_type, description, evidence_text, extraction_method, confidence)
                   values (%s,%s,%s,%s,'source_field',1.0)""", (tid, r["type"], r["description"], r.get("evidence")))

    # -- awards -----------------------------------------------------------
    def upsert_award(self, rec: AwardRecord, cls: Classification, raw_id: int) -> str:
        content = {k: _jsonable(v) for k, v in dataclasses.asdict(rec).items()}
        h = canonical_hash(content)
        existing = self.conn.execute(
            "select id, content_hash from public.contract_awards where source_id=%s and source_record_id=%s for update",
            (self.source_id, rec.source_record_id)).fetchone()
        if existing and existing[1] == h:
            self.conn.execute(
                "update public.contract_awards set last_seen_at=now(), relevance_score=%s, industries=%s, classification=%s where id=%s",
                (cls.relevance, cls.industries, Jsonb(cls.as_json()), existing[0]))
            return "unchanged"
        vals = dict(
            ocid=rec.ocid, reference_number=rec.reference_number, external_contract_number=rec.external_contract_number,
            external_project_id=rec.external_project_id,
            project_id=self.project(rec.external_project_id, rec.project_name, rec.country_code, rec.funding_org_code),
            procuring_entity_id=self.procuring_entity(rec.procuring_entity, rec.country_code),
            funding_organization_id=self.funder_id(rec.funding_org_code), title=rec.title[:1000],
            description=rec.description, country_code=rec.country_code, location=rec.location,
            procurement_method=rec.procurement_method, procurement_category=rec.procurement_category,
            award_date=rec.award_date, contract_signing_date=rec.contract_signing_date,
            expected_completion_date=rec.expected_completion_date, duration_text=rec.duration_text,
            amount=rec.amount, currency=rec.currency, amount_basis=rec.amount_basis or "unknown", status=rec.status,
            source_url=rec.source_url, notice_url=rec.notice_url, industries=cls.industries,
            relevance_score=cls.relevance, classification=Jsonb(cls.as_json()),
            source_confidence=rec.source_confidence, data_quality_flags=rec.data_quality_flags,
            content_hash=h, raw_record_id=raw_id)
        if existing:
            aid = existing[0]
            self.conn.execute(
                f"update public.contract_awards set {', '.join(f'{k}=%s' for k in vals)}, last_seen_at=now() where id=%s",
                (*vals.values(), aid))
            self.conn.execute("delete from public.contract_award_suppliers where award_id=%s", (aid,))
            outcome = "updated"
        else:
            aid = self.conn.execute(
                f"insert into public.contract_awards (source_id, source_record_id, {', '.join(vals)}) values (%s,%s,{', '.join(['%s'] * len(vals))}) returning id",
                (self.source_id, rec.source_record_id, *vals.values())).fetchone()[0]
            self.new_award_ids.append(str(aid))
            outcome = "new"
        for s in rec.suppliers:
            cid = self.contractor(s.name, s.country_code, s.country_name, s.source_supplier_id)
            if not cid:
                continue
            self.conn.execute(
                """insert into public.contract_award_suppliers (award_id, contractor_id, supplier_name_raw, source_supplier_id, role,
                     supplier_country_code, amount, currency, amount_basis)
                   values (%s,%s,%s,%s,%s,%s,%s,%s,%s) on conflict (award_id, contractor_id) do update
                   set amount = coalesce(public.contract_award_suppliers.amount,0) + coalesce(excluded.amount,0)""",
                (aid, cid, s.name, s.source_supplier_id, s.role, s.country_code, s.amount, s.currency, s.amount_basis))
        for c in rec.contracts:
            self.conn.execute(
                """insert into public.contracts (award_id, source_contract_id, title, description, status, period_start, period_end, date_signed, amount, currency, documents)
                   values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                   on conflict (award_id, source_contract_id) do update set status=excluded.status, amount=excluded.amount,
                     documents=excluded.documents, date_signed=excluded.date_signed""",
                (aid, c.source_contract_id, c.title, c.description, c.status, c.period_start, c.period_end, c.date_signed,
                 c.amount, c.currency, Jsonb(c.documents)))
        return outcome

    # -- plans ------------------------------------------------------------
    def upsert_plan(self, rec: PlanRecord, cls: Classification, raw_id: int) -> str:
        row = self.conn.execute(
            """insert into public.procurement_plans (source_id, source_record_id, project_id, title, country_code, funding_organization_id,
                 sector, published_at, document_url, source_url, plan_items, industries, relevance_score, raw_record_id)
               values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
               on conflict (source_id, source_record_id) do update set last_seen_at=now(), title=excluded.title,
                 document_url=excluded.document_url, industries=excluded.industries, relevance_score=excluded.relevance_score
               returning (xmax = 0)""",
            (self.source_id, rec.source_record_id,
             self.project(rec.external_project_id, rec.project_name, rec.country_code, rec.funding_org_code),
             rec.title, rec.country_code, self.funder_id(rec.funding_org_code), rec.sector, rec.published_at,
             rec.document_url, rec.source_url, Jsonb(rec.plan_items), cls.industries, cls.relevance, raw_id)).fetchone()
        return "new" if row and row[0] else "unchanged"
