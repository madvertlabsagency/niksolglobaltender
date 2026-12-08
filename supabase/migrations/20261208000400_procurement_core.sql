-- NIKSOL INTELLIGENCE — Migration 0004
-- Shared (non-tenant) procurement intelligence collected from official sources.

create type public.tender_status as enum (
  'upcoming', 'published', 'open', 'amended', 'closing_soon', 'closed',
  'award_pending', 'awarded', 'cancelled', 'unknown'
);

create type public.notice_kind as enum (
  'invitation_for_bids', 'request_for_quotation', 'request_for_proposal',
  'request_for_expression_of_interest', 'prequalification', 'general_procurement_notice',
  'specific_procurement_notice', 'procurement_plan', 'contract_award_notice',
  'request_for_information', 'other'
);

create type public.verification_status as enum (
  'officially_published', 'provider_verified', 'unverified', 'outdated', 'unknown'
);

-- ---------------------------------------------------------------------------
-- Entities
-- ---------------------------------------------------------------------------
create table public.procuring_entities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text generated always as (public.normalize_org_name(name)) stored,
  country_code char(2) references public.countries (code),
  entity_type text,                       -- ministry, utility, municipality, SOE...
  source_identifiers jsonb not null default '{}'::jsonb,
  website text,
  contact jsonb not null default '{}'::jsonb, -- officially published contact only
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index procuring_entities_identity_key on public.procuring_entities
  (normalized_name, coalesce(country_code, '--'));
create index procuring_entities_name_trgm on public.procuring_entities using gin (name extensions.gin_trgm_ops);
create trigger trg_procuring_entities_updated before update on public.procuring_entities
  for each row execute function public.set_updated_at();

create table public.procurement_projects (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.procurement_sources (id) on delete set null,
  funding_organization_id uuid references public.funding_organizations (id),
  external_project_id text not null,      -- e.g. World Bank P182079
  name text not null,
  country_code char(2) references public.countries (code),
  sector text,
  status text,
  description text,
  total_amount numeric(20,2),
  currency char(3),
  approval_date date,
  closing_date date,
  source_url text,
  industries text[] not null default '{}',
  relevance_score numeric(5,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index procurement_projects_identity_key on public.procurement_projects
  (coalesce(funding_organization_id, '00000000-0000-0000-0000-000000000000'::uuid), external_project_id);
create index procurement_projects_country_idx on public.procurement_projects (country_code);
create trigger trg_procurement_projects_updated before update on public.procurement_projects
  for each row execute function public.set_updated_at();

create table public.procurement_plans (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.procurement_sources (id) on delete restrict,
  source_record_id text not null,
  project_id uuid references public.procurement_projects (id) on delete set null,
  title text not null,
  country_code char(2) references public.countries (code),
  funding_organization_id uuid references public.funding_organizations (id),
  sector text,
  published_at timestamptz,
  document_url text,
  source_url text,
  plan_items jsonb not null default '[]'::jsonb,
  industries text[] not null default '{}',
  relevance_score numeric(5,2) not null default 0,
  raw_record_id bigint references public.raw_source_records (id),
  is_demo boolean not null default false,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (source_id, source_record_id)
);

-- ---------------------------------------------------------------------------
-- Tenders
-- ---------------------------------------------------------------------------
create table public.tenders (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.procurement_sources (id) on delete restrict,
  source_record_id text not null,
  ocid text,                              -- OCDS contracting process id
  reference_number text,                  -- official tender / bid reference
  project_id uuid references public.procurement_projects (id) on delete set null,
  external_project_id text,
  title text not null,
  description text,
  title_original text,
  description_original text,
  original_language text,                 -- BCP-47 / ISO 639-1
  notice_type_raw text,
  notice_kind public.notice_kind not null default 'other',
  source_status text,                     -- verbatim status from source
  lifecycle_status public.tender_status not null default 'unknown', -- source-derived (cancelled/awarded/amended/published)
  country_code char(2) references public.countries (code),
  location text,
  procuring_entity_id uuid references public.procuring_entities (id) on delete set null,
  funding_organization_id uuid references public.funding_organizations (id),
  procurement_method text,
  procurement_method_code text,
  procurement_category text,              -- goods / works / consulting_services / non_consulting_services / services
  bidding_scope text not null default 'unknown' check (bidding_scope in ('international', 'national', 'unknown')),
  estimated_value numeric(20,2),
  currency char(3),
  value_is_disclosed boolean not null default false,
  published_at timestamptz,               -- source publication date
  deadline_at timestamptz,                -- submission deadline (UTC when known)
  deadline_raw text,                      -- verbatim deadline text
  deadline_timezone text,                 -- IANA tz if source states it
  deadline_is_date_only boolean not null default false,
  opening_at timestamptz,
  source_url text,                        -- official notice URL
  contact jsonb not null default '{}'::jsonb, -- officially published procurement contact
  industries text[] not null default '{}',
  relevance_score numeric(5,2) not null default 0, -- generic energy relevance (0-100)
  classification jsonb not null default '{}'::jsonb, -- matched keywords, evidence
  cpv_codes text[] not null default '{}',
  unspsc_codes text[] not null default '{}',
  source_codes text[] not null default '{}',
  content_hash text not null,
  version int not null default 1,
  raw_record_id bigint references public.raw_source_records (id),
  duplicate_of uuid references public.tenders (id) on delete set null,
  dedup_key text,
  is_demo boolean not null default false,  -- demo fixtures are never mixed with live data
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_verified_at timestamptz not null default now(),
  last_changed_at timestamptz not null default now(),
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple', public.immutable_unaccent(coalesce(title, ''))), 'A') ||
    setweight(to_tsvector('simple', public.immutable_unaccent(coalesce(reference_number, '') || ' ' || coalesce(external_project_id, ''))), 'A') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'B') ||
    setweight(to_tsvector('simple', public.immutable_unaccent(coalesce(title_original, '') || ' ' || coalesce(location, ''))), 'C')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_id, source_record_id)
);
create index tenders_search_idx on public.tenders using gin (search_vector);
create index tenders_title_trgm on public.tenders using gin (title extensions.gin_trgm_ops);
create index tenders_country_idx on public.tenders (country_code, deadline_at);
create index tenders_deadline_idx on public.tenders (deadline_at) where deadline_at is not null;
create index tenders_published_idx on public.tenders (published_at desc);
create index tenders_relevance_idx on public.tenders (relevance_score desc) where relevance_score > 0;
create index tenders_industries_idx on public.tenders using gin (industries);
create index tenders_ocid_idx on public.tenders (ocid) where ocid is not null;
create index tenders_reference_idx on public.tenders (lower(reference_number)) where reference_number is not null;
create index tenders_project_idx on public.tenders (external_project_id) where external_project_id is not null;
create index tenders_dedup_idx on public.tenders (dedup_key) where dedup_key is not null;
create trigger trg_tenders_updated before update on public.tenders
  for each row execute function public.set_updated_at();

-- Effective status computed at read time so a tender is never shown as open
-- after its deadline, regardless of what the source page still says.
create or replace function public.effective_tender_status(
  lifecycle public.tender_status, deadline timestamptz, kind public.notice_kind,
  published timestamptz, as_of timestamptz default now())
returns public.tender_status language sql stable as $$
  select case
    when lifecycle in ('cancelled', 'awarded') then lifecycle
    when kind = 'contract_award_notice' then 'awarded'::public.tender_status
    when kind in ('general_procurement_notice', 'procurement_plan') and deadline is null then 'upcoming'::public.tender_status
    when deadline is null then
      case when lifecycle = 'amended' then 'amended'::public.tender_status
           when published is not null then 'published'::public.tender_status
           else 'unknown'::public.tender_status end
    when deadline < as_of then
      case when lifecycle = 'award_pending' then 'award_pending'::public.tender_status
           else 'closed'::public.tender_status end
    when deadline < as_of + interval '7 days' then 'closing_soon'::public.tender_status
    when lifecycle = 'amended' then 'amended'::public.tender_status
    when published is not null and published > as_of then 'upcoming'::public.tender_status
    else 'open'::public.tender_status
  end
$$;

create table public.tender_versions (
  id bigint generated always as identity primary key,
  tender_id uuid not null references public.tenders (id) on delete cascade,
  version int not null,
  change_type text not null check (change_type in
    ('created', 'updated', 'amended', 'deadline_extended', 'deadline_shortened', 'cancelled', 'awarded', 'reopened')),
  changed_fields text[] not null default '{}',
  snapshot jsonb not null,
  raw_record_id bigint references public.raw_source_records (id),
  detected_at timestamptz not null default now(),
  unique (tender_id, version)
);

create table public.tender_amendments (
  id uuid primary key default gen_random_uuid(),
  tender_id uuid not null references public.tenders (id) on delete cascade,
  amendment_type text not null check (amendment_type in
    ('deadline_extension', 'deadline_change', 'scope_change', 'document_added', 'cancellation', 'clarification', 'other')),
  description text,
  previous_deadline_at timestamptz,
  new_deadline_at timestamptz,
  source_published_at timestamptz,
  source_url text,
  detected_at timestamptz not null default now()
);
create index tender_amendments_tender_idx on public.tender_amendments (tender_id, detected_at desc);

create table public.tender_lots (
  id uuid primary key default gen_random_uuid(),
  tender_id uuid not null references public.tenders (id) on delete cascade,
  source_lot_id text not null,
  title text,
  description text,
  estimated_value numeric(20,2),
  currency char(3),
  status text,
  unique (tender_id, source_lot_id)
);

create table public.tender_documents (
  id uuid primary key default gen_random_uuid(),
  tender_id uuid not null references public.tenders (id) on delete cascade,
  source_document_id text,
  title text not null,
  description text,
  document_type text,
  url text,
  format text,
  language text,
  published_at timestamptz,
  modified_at timestamptz,
  storage_path text,              -- only when the licence permits storing a copy
  sha256 text,
  byte_size bigint,
  page_count int,
  text_status text not null default 'not_fetched' check (text_status in
    ('not_fetched', 'fetched', 'extracted', 'ocr_pending', 'failed', 'not_permitted')),
  created_at timestamptz not null default now(),
  unique (tender_id, url)
);

-- Requirements extracted from notices / documents with evidence pointers.
create table public.tender_requirements (
  id uuid primary key default gen_random_uuid(),
  tender_id uuid not null references public.tenders (id) on delete cascade,
  requirement_type text not null check (requirement_type in (
    'scope', 'technical_specification', 'equipment', 'eligibility', 'certification',
    'experience', 'turnover', 'financial', 'bid_security', 'performance_security',
    'submission_method', 'documentation', 'local_registration', 'joint_venture',
    'site_visit', 'deadline', 'risk', 'missing_information', 'other')),
  description text not null,
  value_text text,
  value_numeric numeric(20,2),
  currency char(3),
  is_mandatory boolean,
  evidence_text text,              -- verbatim source passage
  evidence_document_id uuid,       -- tender_documents.id or documents.id
  evidence_page int,
  extraction_method text not null check (extraction_method in ('source_field', 'rule', 'ai', 'manual')),
  confidence numeric(3,2),
  ai_analysis_id uuid,
  created_at timestamptz not null default now()
);
create index tender_requirements_tender_idx on public.tender_requirements (tender_id, requirement_type);

-- ---------------------------------------------------------------------------
-- Contractors (suppliers / award winners)
-- ---------------------------------------------------------------------------
create table public.contractors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text generated always as (public.normalize_org_name(name)) stored,
  country_code char(2) references public.countries (code),
  country_name_raw text,
  website text,
  description text,
  source_identifiers jsonb not null default '{}'::jsonb, -- {"worldbank_supplier_id": "316882"}
  verified_services text[] not null default '{}',
  certifications jsonb not null default '[]'::jsonb,
  linkedin_url text,
  enrichment_status text not null default 'not_started' check (enrichment_status in
    ('not_started', 'queued', 'in_progress', 'enriched', 'failed', 'not_permitted')),
  enrichment_evidence jsonb not null default '[]'::jsonb,
  last_verified_at timestamptz,
  -- derived statistics (refreshed by the pipeline)
  award_count int not null default 0,
  relevant_award_count int not null default 0,
  total_award_value_usd numeric(20,2),
  first_award_date date,
  last_award_date date,
  active_countries text[] not null default '{}',
  industries text[] not null default '{}',
  search_vector tsvector generated always as (
    to_tsvector('simple', public.immutable_unaccent(coalesce(name, '') || ' ' || coalesce(description, '')))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index contractors_identity_key on public.contractors (normalized_name, coalesce(country_code, '--'));
create index contractors_name_trgm on public.contractors using gin (name extensions.gin_trgm_ops);
create index contractors_search_idx on public.contractors using gin (search_vector);
create index contractors_source_ids_idx on public.contractors using gin (source_identifiers jsonb_path_ops);
create trigger trg_contractors_updated before update on public.contractors
  for each row execute function public.set_updated_at();

create table public.contractor_aliases (
  id uuid primary key default gen_random_uuid(),
  contractor_id uuid not null references public.contractors (id) on delete cascade,
  alias text not null,
  normalized_alias text generated always as (public.normalize_org_name(alias)) stored,
  source_id uuid references public.procurement_sources (id) on delete set null,
  source_identifier text,
  created_at timestamptz not null default now(),
  unique (contractor_id, alias)
);
create index contractor_aliases_norm_idx on public.contractor_aliases (normalized_alias);

-- Business contact channels only; never invented, always labelled.
create table public.contractor_contacts (
  id uuid primary key default gen_random_uuid(),
  contractor_id uuid not null references public.contractors (id) on delete cascade,
  contact_type text not null default 'general' check (contact_type in
    ('general', 'sales', 'procurement', 'partnerships', 'press', 'named_person')),
  name text,
  title text,
  email text,
  phone text,
  website text,
  address text,
  verification_status public.verification_status not null default 'unknown',
  source_url text,
  evidence text,
  collected_at timestamptz not null default now(),
  last_verified_at timestamptz
);
create index contractor_contacts_contractor_idx on public.contractor_contacts (contractor_id);

-- ---------------------------------------------------------------------------
-- Contract awards
-- ---------------------------------------------------------------------------
create table public.contract_awards (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.procurement_sources (id) on delete restrict,
  source_record_id text not null,
  ocid text,
  reference_number text,                 -- borrower / tender reference
  external_contract_number text,         -- e.g. WB contract number
  external_project_id text,
  project_id uuid references public.procurement_projects (id) on delete set null,
  tender_id uuid references public.tenders (id) on delete set null,
  tender_link_method text check (tender_link_method in ('ocid', 'reference_number', 'fuzzy', 'manual')),
  tender_link_confidence numeric(3,2),
  tender_link_status text check (tender_link_status in ('confirmed', 'probable', 'needs_review', 'rejected')),
  procuring_entity_id uuid references public.procuring_entities (id) on delete set null,
  funding_organization_id uuid references public.funding_organizations (id),
  title text not null,
  description text,                      -- contract scope
  country_code char(2) references public.countries (code),
  location text,
  procurement_method text,
  procurement_category text,
  award_date date,
  contract_signing_date date,
  expected_completion_date date,
  duration_text text,
  amount numeric(20,2),
  currency char(3),
  amount_basis text check (amount_basis in ('award_value', 'contract_value', 'signed_contract_price',
    'evaluated_bid_price', 'split_equally_per_member', 'unknown')),
  status text not null default 'unknown' check (status in ('active', 'pending', 'cancelled', 'unsuccessful', 'completed', 'unknown')),
  source_url text,
  notice_url text,
  industries text[] not null default '{}',
  relevance_score numeric(5,2) not null default 0,
  classification jsonb not null default '{}'::jsonb,
  source_confidence text not null default 'high' check (source_confidence in ('high', 'medium', 'low')),
  data_quality_flags text[] not null default '{}',
  content_hash text not null,
  raw_record_id bigint references public.raw_source_records (id),
  is_demo boolean not null default false,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple', public.immutable_unaccent(coalesce(title, ''))), 'A') ||
    setweight(to_tsvector('simple', coalesce(reference_number, '') || ' ' || coalesce(external_project_id, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_id, source_record_id)
);
create index contract_awards_search_idx on public.contract_awards using gin (search_vector);
create index contract_awards_country_idx on public.contract_awards (country_code, award_date desc);
create index contract_awards_date_idx on public.contract_awards (coalesce(award_date, contract_signing_date) desc);
create index contract_awards_tender_idx on public.contract_awards (tender_id) where tender_id is not null;
create index contract_awards_reference_idx on public.contract_awards (lower(reference_number)) where reference_number is not null;
create index contract_awards_relevance_idx on public.contract_awards (relevance_score desc) where relevance_score > 0;
create index contract_awards_industries_idx on public.contract_awards using gin (industries);
create trigger trg_contract_awards_updated before update on public.contract_awards
  for each row execute function public.set_updated_at();

-- One row per supplier; supports consortia / JVs and multiple awardees.
create table public.contract_award_suppliers (
  id uuid primary key default gen_random_uuid(),
  award_id uuid not null references public.contract_awards (id) on delete cascade,
  contractor_id uuid not null references public.contractors (id) on delete restrict,
  supplier_name_raw text not null,
  source_supplier_id text,
  role text not null default 'unknown' check (role in ('sole_awardee', 'consortium_lead', 'consortium_member', 'unknown')),
  supplier_country_code char(2) references public.countries (code),
  amount numeric(20,2),
  currency char(3),
  amount_basis text,
  unique (award_id, contractor_id)
);
create index contract_award_suppliers_contractor_idx on public.contract_award_suppliers (contractor_id);

create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  award_id uuid not null references public.contract_awards (id) on delete cascade,
  source_contract_id text not null,
  title text,
  description text,
  status text,
  period_start date,
  period_end date,
  date_signed date,
  amount numeric(20,2),
  currency char(3),
  documents jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (award_id, source_contract_id)
);
