"""Normalised record types produced by connectors."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Any, Iterator


@dataclass
class DocumentRef:
    title: str
    url: str | None
    document_type: str | None = None
    format: str | None = None
    language: str | None = None
    published_at: datetime | None = None
    modified_at: datetime | None = None
    source_document_id: str | None = None
    description: str | None = None


@dataclass
class SupplierRef:
    name: str
    country_code: str | None = None
    country_name: str | None = None
    source_supplier_id: str | None = None
    role: str = "unknown"  # sole_awardee | consortium_lead | consortium_member | unknown
    amount: float | None = None
    currency: str | None = None
    amount_basis: str | None = None
    address: str | None = None


@dataclass
class ContractRef:
    source_contract_id: str
    title: str | None = None
    description: str | None = None
    status: str | None = None
    period_start: date | None = None
    period_end: date | None = None
    date_signed: date | None = None
    amount: float | None = None
    currency: str | None = None
    documents: list[dict] = field(default_factory=list)


@dataclass
class TenderRecord:
    source_record_id: str
    title: str
    description: str | None = None
    ocid: str | None = None
    reference_number: str | None = None
    external_project_id: str | None = None
    project_name: str | None = None
    funding_org_code: str | None = None
    title_original: str | None = None
    description_original: str | None = None
    original_language: str | None = None
    notice_type_raw: str | None = None
    notice_kind: str = "other"
    source_status: str | None = None
    lifecycle_status: str = "published"
    country_code: str | None = None
    location: str | None = None
    procuring_entity: str | None = None
    procuring_entity_ids: dict = field(default_factory=dict)
    procurement_method: str | None = None
    procurement_method_code: str | None = None
    procurement_category: str | None = None
    bidding_scope: str = "unknown"
    estimated_value: float | None = None
    currency: str | None = None
    published_at: datetime | None = None
    deadline_at: datetime | None = None
    deadline_raw: str | None = None
    deadline_timezone: str | None = None
    deadline_is_date_only: bool = False
    opening_at: datetime | None = None
    source_url: str | None = None
    contact: dict = field(default_factory=dict)
    cpv_codes: list[str] = field(default_factory=list)
    source_codes: list[str] = field(default_factory=list)
    documents: list[DocumentRef] = field(default_factory=list)
    requirements: list[dict] = field(default_factory=list)  # from structured source fields only
    extra_classification: dict = field(default_factory=dict)

    record_kind = "tender"

    def text_for_classification(self) -> tuple[str, str]:
        return (self.title or "", " ".join(x for x in [self.description, self.project_name, self.procurement_category] if x))


@dataclass
class AwardRecord:
    source_record_id: str
    title: str
    description: str | None = None
    ocid: str | None = None
    reference_number: str | None = None
    external_contract_number: str | None = None
    external_project_id: str | None = None
    project_name: str | None = None
    funding_org_code: str | None = None
    country_code: str | None = None
    location: str | None = None
    procuring_entity: str | None = None
    procurement_method: str | None = None
    procurement_category: str | None = None
    award_date: date | None = None
    contract_signing_date: date | None = None
    expected_completion_date: date | None = None
    duration_text: str | None = None
    amount: float | None = None
    currency: str | None = None
    amount_basis: str | None = None
    status: str = "active"
    source_url: str | None = None
    notice_url: str | None = None
    suppliers: list[SupplierRef] = field(default_factory=list)
    contracts: list[ContractRef] = field(default_factory=list)
    source_confidence: str = "high"
    data_quality_flags: list[str] = field(default_factory=list)

    record_kind = "award"

    def text_for_classification(self) -> tuple[str, str]:
        return (self.title or "", " ".join(x for x in [self.description, self.project_name, self.procurement_category] if x))


@dataclass
class PlanRecord:
    source_record_id: str
    title: str
    country_code: str | None = None
    external_project_id: str | None = None
    project_name: str | None = None
    funding_org_code: str | None = None
    sector: str | None = None
    published_at: datetime | None = None
    document_url: str | None = None
    source_url: str | None = None
    plan_items: list[dict] = field(default_factory=list)

    record_kind = "plan"

    def text_for_classification(self) -> tuple[str, str]:
        return (self.title or "", " ".join(x for x in [self.project_name, self.sector] if x))


NormalizedRecord = TenderRecord | AwardRecord | PlanRecord


@dataclass
class RawItem:
    source_record_id: str
    record_type: str
    payload: Any
    source_url: str | None = None
    published_at: datetime | None = None


@dataclass
class Page:
    items: list[RawItem]
    checkpoint: dict | None = None   # checkpoint to persist after this page commits
    label: str = ""
    fetch_errors: list[dict] = field(default_factory=list)  # source-side gaps to record in the DLQ


PageIterator = Iterator[Page]
