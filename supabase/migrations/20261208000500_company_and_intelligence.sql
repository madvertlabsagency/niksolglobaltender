-- NIKSOL INTELLIGENCE — Migration 0005
-- Tenant-owned company capability profile and intelligence outputs.
-- Every row carries organization_id and is isolated by RLS (migration 0007).

create type public.fact_status as enum ('confirmed', 'claimed_unverified', 'unknown', 'not_available');

-- ---------------------------------------------------------------------------
-- Company capability profile
-- ---------------------------------------------------------------------------
create table public.company_profiles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations (id) on delete cascade,
  legal_name text,
  trading_name text,
  website text,
  headquarters_country char(2) references public.countries (code),
  headquarters_city text,
  year_established int check (year_established between 1800 and 2100),
  employee_count int check (employee_count >= 0),
  engineering_staff_count int check (engineering_staff_count >= 0),
  description text,
  installed_solar_capacity_mw numeric(12,3) check (installed_solar_capacity_mw >= 0),
  largest_project_mw numeric(12,3) check (largest_project_mw >= 0),
  utility_scale_experience public.fact_status not null default 'unknown',
  commercial_experience public.fact_status not null default 'unknown',
  industrial_experience public.fact_status not null default 'unknown',
  annual_turnover numeric(20,2) check (annual_turnover >= 0),
  turnover_currency char(3),
  turnover_year int,
  max_bid_security numeric(20,2) check (max_bid_security >= 0),
  bid_security_currency char(3),
  preferred_project_min numeric(20,2),
  preferred_project_max numeric(20,2),
  preferred_project_currency char(3),
  target_countries text[] not null default '{}',
  geographic_experience text[] not null default '{}', -- countries where work was delivered (ISO2)
  existing_partnerships text,
  equipment_supply_notes text,
  shariah_screening_enabled boolean not null default false,
  -- Per-field provenance: {"annual_turnover": {"status": "confirmed", "source": "doc:<id>", "confirmed_by": "...", "at": "..."}}
  field_provenance jsonb not null default '{}'::jsonb,
  completeness numeric(5,2) not null default 0,
  version int not null default 1,
  confirmed_by uuid references public.users (id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_company_profiles_updated before update on public.company_profiles
  for each row execute function public.set_updated_at();

-- Capability taxonomy codes match public.industries.code where possible.
create table public.company_capabilities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  capability_code text not null references public.industries (code),
  role text not null default 'any' check (role in ('any', 'epc', 'subcontractor', 'supplier', 'consultant', 'om_provider')),
  status public.fact_status not null default 'claimed_unverified',
  description text,
  max_capacity_mw numeric(12,3),
  years_experience int,
  countries_delivered text[] not null default '{}',
  evidence text,
  source text not null default 'manual' check (source in ('manual', 'document_extraction', 'website_extraction')),
  source_document_id uuid,
  confirmed_by uuid references public.users (id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, capability_code, role)
);
create trigger trg_company_capabilities_updated before update on public.company_capabilities
  for each row execute function public.set_updated_at();

create table public.company_certifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,                       -- e.g. ISO 9001:2015, PEC C-1
  certification_type text not null default 'certification' check (certification_type in
    ('certification', 'registration', 'license', 'prequalification', 'membership')),
  issuing_body text,
  reference_number text,
  country_code char(2) references public.countries (code),
  valid_from date,
  valid_until date,
  status public.fact_status not null default 'claimed_unverified',
  document_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_company_certifications_updated before update on public.company_certifications
  for each row execute function public.set_updated_at();

create table public.company_project_references (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  project_name text not null,
  client_name text,
  country_code char(2) references public.countries (code),
  city text,
  year_completed int,
  capacity_mw numeric(12,3),
  contract_value numeric(20,2),
  currency char(3),
  role text not null default 'epc' check (role in ('epc', 'subcontractor', 'supplier', 'consultant', 'jv_partner', 'om_provider')),
  segment text check (segment in ('utility_scale', 'commercial', 'industrial', 'residential', 'off_grid', 'other')),
  capability_codes text[] not null default '{}',
  description text,
  status public.fact_status not null default 'claimed_unverified',
  document_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_company_project_refs_updated before update on public.company_project_references
  for each row execute function public.set_updated_at();

-- Ethical / Shariah-compliance exclusions applied as hard filters in matching.
create table public.company_exclusions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  exclusion_type text not null check (exclusion_type in
    ('keyword', 'industry', 'country', 'funding_organization', 'financing_structure', 'procuring_entity')),
  value text not null,
  reason text,
  is_shariah boolean not null default false,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, exclusion_type, value)
);

-- ---------------------------------------------------------------------------
-- Opportunity matching & decision support
-- ---------------------------------------------------------------------------
create table public.opportunity_matches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  tender_id uuid references public.tenders (id) on delete cascade,
  award_id uuid references public.contract_awards (id) on delete cascade,
  total_score numeric(5,2) not null,          -- 0-100, NOT a win probability
  direct_bid_score numeric(5,2),
  subcontract_score numeric(5,2),
  jv_score numeric(5,2),
  supply_score numeric(5,2),
  best_route text check (best_route in ('direct_bid', 'subcontract', 'jv', 'supply', 'consultancy', 'om', 'none')),
  component_scores jsonb not null,            -- per-dimension score, weight, evidence
  evidence jsonb not null default '[]'::jsonb,
  strengths text[] not null default '{}',
  risks text[] not null default '{}',
  missing_information text[] not null default '{}',
  recommended_action text,
  eligibility_status text not null default 'unknown' check (eligibility_status in
    ('eligible', 'likely_eligible', 'needs_review', 'not_eligible', 'unknown')),
  disqualified boolean not null default false,
  disqualification_reasons text[] not null default '{}',
  weights jsonb not null,
  engine_version text not null,
  profile_version int,
  subject_hash text,                          -- input fingerprint for idempotent recompute
  user_status text not null default 'new' check (user_status in ('new', 'reviewed', 'saved', 'pursuing', 'dismissed')),
  assigned_to uuid references public.users (id) on delete set null,
  computed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((tender_id is not null) <> (award_id is not null))
);
create unique index opportunity_matches_tender_key on public.opportunity_matches (organization_id, tender_id) where tender_id is not null;
create unique index opportunity_matches_award_key on public.opportunity_matches (organization_id, award_id) where award_id is not null;
create index opportunity_matches_score_idx on public.opportunity_matches (organization_id, total_score desc);
create trigger trg_opportunity_matches_updated before update on public.opportunity_matches
  for each row execute function public.set_updated_at();

create table public.eligibility_assessments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  tender_id uuid not null references public.tenders (id) on delete cascade,
  status text not null check (status in ('eligible', 'likely_eligible', 'needs_review', 'not_eligible', 'unknown')),
  checks jsonb not null,                      -- [{requirement, source_evidence, company_evidence, result}]
  gaps text[] not null default '{}',
  method text not null check (method in ('rules', 'ai', 'rules_and_ai', 'manual')),
  ai_analysis_id uuid,
  profile_version int,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index eligibility_assessments_tender_idx on public.eligibility_assessments (organization_id, tender_id, created_at desc);

create type public.bid_recommendation as enum (
  'pursue_direct_bid', 'pursue_joint_venture', 'pursue_subcontracting',
  'explore_equipment_supply', 'request_more_information', 'monitor', 'do_not_pursue'
);

create table public.bid_decisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  tender_id uuid not null references public.tenders (id) on delete cascade,
  recommendation public.bid_recommendation not null,
  executive_summary text not null,
  factors jsonb not null,               -- per-factor assessments
  reasons jsonb not null default '[]'::jsonb,
  risks jsonb not null default '[]'::jsonb,
  missing_prerequisites jsonb not null default '[]'::jsonb,
  required_documents jsonb not null default '[]'::jsonb,
  team_actions jsonb not null default '[]'::jsonb,
  preparation_timeline jsonb not null default '[]'::jsonb,
  method text not null check (method in ('rules', 'ai', 'rules_and_ai')),
  ai_analysis_id uuid,
  final_decision public.bid_recommendation,  -- human decision, recorded separately
  final_decision_by uuid references public.users (id) on delete set null,
  final_decision_at timestamptz,
  final_decision_note text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index bid_decisions_tender_idx on public.bid_decisions (organization_id, tender_id, created_at desc);

create table public.subcontracting_opportunities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  award_id uuid not null references public.contract_awards (id) on delete cascade,
  contractor_id uuid not null references public.contractors (id) on delete cascade,
  evidence_level text not null default 'ai_inferred' check (evidence_level in ('confirmed', 'ai_inferred', 'rule_inferred')),
  status text not null default 'potential' check (status in ('potential', 'qualified', 'pursuing', 'won', 'lost', 'dismissed')),
  fit_score numeric(5,2),
  components jsonb not null default '[]'::jsonb, -- [{category, rationale, matched_capability, capability_status, evidence}]
  timing_assessment text,
  commercial_relevance text,
  recommended_approach text,
  evidence jsonb not null default '[]'::jsonb,
  crm_opportunity_id uuid,
  generated_by text not null default 'rules' check (generated_by in ('rules', 'ai', 'manual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, award_id, contractor_id)
);
create trigger trg_subcontracting_updated before update on public.subcontracting_opportunities
  for each row execute function public.set_updated_at();

-- Organisation-specific partner view of a contractor.
create table public.partner_profiles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  contractor_id uuid not null references public.contractors (id) on delete cascade,
  partner_categories text[] not null default '{}',
  strategic_fit_score numeric(5,2),
  fit_rationale jsonb not null default '[]'::jsonb,
  complementary_capabilities text[] not null default '{}',
  market_access text[] not null default '{}',
  suggested_models text[] not null default '{}',
  partnership_status text not null default 'prospect' check (partnership_status in
    ('prospect', 'researching', 'contacted', 'in_discussion', 'active_partner', 'not_suitable')),
  notes text,
  last_reviewed_at timestamptz,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, contractor_id)
);
create trigger trg_partner_profiles_updated before update on public.partner_profiles
  for each row execute function public.set_updated_at();

create table public.joint_venture_opportunities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  tender_id uuid references public.tenders (id) on delete cascade,
  partner_contractor_id uuid references public.contractors (id) on delete set null,
  title text not null,
  rationale text,
  complementary_capabilities jsonb not null default '[]'::jsonb,
  market_access text,
  partnership_model text check (partnership_model in
    ('joint_venture', 'consortium', 'teaming_agreement', 'subcontract', 'local_agent', 'distribution', 'undecided')),
  status text not null default 'identified' check (status in
    ('identified', 'researching', 'contacted', 'negotiating', 'agreed', 'declined', 'closed')),
  readiness_checklist jsonb not null default '[]'::jsonb,
  fit_score numeric(5,2),
  jurisdiction_notes text,           -- must cite the specific tender / jurisdiction rules
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_jv_opps_updated before update on public.joint_venture_opportunities
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- AI analyses & usage
-- ---------------------------------------------------------------------------
create table public.ai_analyses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  subject_type text not null check (subject_type in
    ('tender', 'award', 'document', 'contractor', 'company_profile', 'briefing', 'crm_opportunity')),
  subject_id uuid,
  analysis_type text not null check (analysis_type in (
    'tender_summary', 'requirement_extraction', 'eligibility', 'bid_no_bid', 'subcontracting',
    'partner_fit', 'outreach', 'daily_briefing', 'document_summary', 'document_qa',
    'capability_extraction', 'translation', 'market_research')),
  provider text not null,
  model text not null,
  prompt_version text not null,
  input_hash text not null,
  output jsonb,
  citations jsonb not null default '[]'::jsonb,
  status text not null check (status in ('succeeded', 'failed', 'rejected_validation', 'not_configured')),
  error text,
  tokens_in int,
  tokens_out int,
  cost_usd numeric(12,6),
  latency_ms int,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index ai_analyses_subject_idx on public.ai_analyses (organization_id, subject_type, subject_id, created_at desc);

create table public.ai_usage_logs (
  id bigint generated always as identity primary key,
  organization_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.users (id) on delete set null,
  provider text not null,
  model text not null,
  operation text not null,
  tokens_in int,
  tokens_out int,
  cost_usd numeric(12,6),
  latency_ms int,
  status text not null,
  created_at timestamptz not null default now()
);
create index ai_usage_logs_org_idx on public.ai_usage_logs (organization_id, created_at desc);

-- Embeddings for semantic search. organization_id null = shared entity.
create table public.embeddings (
  id bigint generated always as identity primary key,
  organization_id uuid references public.organizations (id) on delete cascade,
  entity_type text not null check (entity_type in ('tender', 'award', 'contractor', 'document_chunk', 'capability')),
  entity_id uuid not null,
  chunk_index int not null default 0,
  provider text not null,
  model text not null,
  content_hash text not null,
  embedding extensions.vector(1536) not null,
  created_at timestamptz not null default now(),
  unique (entity_type, entity_id, chunk_index, model)
);
create index embeddings_hnsw_idx on public.embeddings using hnsw (embedding extensions.vector_cosine_ops);
