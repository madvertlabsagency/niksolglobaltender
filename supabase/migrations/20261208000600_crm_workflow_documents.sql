-- NIKSOL INTELLIGENCE — Migration 0006
-- Business development CRM, outreach, tasks, notes, attachments, watchlists,
-- saved searches, notifications, uploaded documents and daily briefings.

create type public.crm_stage as enum (
  'opportunity_discovered', 'under_research', 'qualified', 'partner_identified',
  'outreach_prepared', 'contacted', 'response_received', 'meeting_scheduled',
  'technical_discussion', 'proposal_requested', 'proposal_submitted', 'negotiation',
  'contract_won', 'contract_lost', 'nurturing'
);

-- ---------------------------------------------------------------------------
-- CRM
-- ---------------------------------------------------------------------------
create table public.crm_companies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  contractor_id uuid references public.contractors (id) on delete set null,
  name text not null,
  country_code char(2) references public.countries (code),
  website text,
  linkedin_url text,
  company_type text check (company_type in ('epc_contractor', 'construction', 'solar_company', 'developer',
    'electrical_engineering', 'distributor', 'consultancy', 'trading', 'installer', 'om_provider',
    'procuring_entity', 'funder', 'other')),
  relationship text not null default 'prospect' check (relationship in
    ('prospect', 'partner', 'client', 'competitor', 'supplier', 'other')),
  description text,
  owner_id uuid references public.users (id) on delete set null,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index crm_companies_contractor_key on public.crm_companies (organization_id, contractor_id) where contractor_id is not null;
create index crm_companies_org_idx on public.crm_companies (organization_id, name);
create trigger trg_crm_companies_updated before update on public.crm_companies
  for each row execute function public.set_updated_at();

create table public.crm_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  company_id uuid references public.crm_companies (id) on delete set null,
  full_name text not null,
  job_title text,
  email extensions.citext,
  phone text,
  linkedin_url text,
  verification_status public.verification_status not null default 'unknown',
  source text,                            -- where the contact detail came from
  source_url text,
  do_not_contact boolean not null default false,
  notes text,
  owner_id uuid references public.users (id) on delete set null,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index crm_contacts_org_idx on public.crm_contacts (organization_id, company_id);
create trigger trg_crm_contacts_updated before update on public.crm_contacts
  for each row execute function public.set_updated_at();

create table public.crm_opportunities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null,
  stage public.crm_stage not null default 'opportunity_discovered',
  stage_changed_at timestamptz not null default now(),
  opportunity_type text not null default 'direct_bid' check (opportunity_type in
    ('direct_bid', 'subcontracting', 'joint_venture', 'equipment_supply', 'consultancy', 'om', 'partnership', 'other')),
  company_id uuid references public.crm_companies (id) on delete set null,
  primary_contact_id uuid references public.crm_contacts (id) on delete set null,
  owner_id uuid references public.users (id) on delete set null,
  -- traceability back to procurement sources
  tender_id uuid references public.tenders (id) on delete set null,
  award_id uuid references public.contract_awards (id) on delete set null,
  subcontracting_opportunity_id uuid references public.subcontracting_opportunities (id) on delete set null,
  jv_opportunity_id uuid references public.joint_venture_opportunities (id) on delete set null,
  match_id uuid references public.opportunity_matches (id) on delete set null,
  source_summary text,
  estimated_value numeric(20,2),
  currency char(3),
  expected_close_date date,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'critical')),
  lost_reason text,
  won_value numeric(20,2),
  closed_at timestamptz,
  position int not null default 0,         -- ordering within kanban column
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index crm_opportunities_stage_idx on public.crm_opportunities (organization_id, stage, position);
create index crm_opportunities_tender_idx on public.crm_opportunities (tender_id) where tender_id is not null;
create trigger trg_crm_opportunities_updated before update on public.crm_opportunities
  for each row execute function public.set_updated_at();

alter table public.subcontracting_opportunities
  add constraint subcontracting_crm_fk foreign key (crm_opportunity_id)
  references public.crm_opportunities (id) on delete set null;

create table public.crm_activities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  opportunity_id uuid references public.crm_opportunities (id) on delete cascade,
  company_id uuid references public.crm_companies (id) on delete cascade,
  contact_id uuid references public.crm_contacts (id) on delete set null,
  activity_type text not null check (activity_type in
    ('note', 'call', 'email', 'meeting', 'linkedin', 'proposal', 'stage_change', 'follow_up', 'system')),
  subject text not null,
  body text,
  occurred_at timestamptz not null default now(),
  scheduled_at timestamptz,               -- meetings / follow-ups in the future
  location text,
  attendees text[] not null default '{}',
  outcome text,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index crm_activities_opp_idx on public.crm_activities (organization_id, opportunity_id, occurred_at desc);
create index crm_activities_scheduled_idx on public.crm_activities (organization_id, scheduled_at) where scheduled_at is not null;

-- ---------------------------------------------------------------------------
-- Outreach (drafts only by default; sending requires approval + integration)
-- ---------------------------------------------------------------------------
create table public.outreach_sequences (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  description text,
  steps jsonb not null default '[]'::jsonb,   -- [{day_offset, draft_type, channel}]
  status text not null default 'draft' check (status in ('draft', 'active', 'paused', 'archived')),
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_outreach_sequences_updated before update on public.outreach_sequences
  for each row execute function public.set_updated_at();

create table public.outreach_drafts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  opportunity_id uuid references public.crm_opportunities (id) on delete set null,
  company_id uuid references public.crm_companies (id) on delete set null,
  contact_id uuid references public.crm_contacts (id) on delete set null,
  contractor_id uuid references public.contractors (id) on delete set null,
  sequence_id uuid references public.outreach_sequences (id) on delete set null,
  draft_type text not null check (draft_type in (
    'introduction_email', 'subcontracting_proposal', 'jv_introduction', 'follow_up_email',
    'linkedin_connection', 'linkedin_follow_up', 'meeting_request', 'capability_statement',
    'proposal_cover_letter')),
  channel text not null default 'email' check (channel in ('email', 'linkedin', 'letter', 'document')),
  recipient_type text check (recipient_type in ('winning_contractor', 'project_developer', 'procurement_department',
    'engineering_firm', 'jv_partner', 'equipment_distributor', 'consultant', 'other')),
  subject text,
  body text not null,
  generation_method text not null check (generation_method in ('ai', 'template', 'manual')),
  facts_used jsonb not null default '[]'::jsonb,  -- verified facts the draft relies on, with sources
  unverified_claims jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in
    ('draft', 'pending_approval', 'approved', 'rejected', 'sent', 'failed')),
  approved_by uuid references public.users (id) on delete set null,
  approved_at timestamptz,
  rejection_reason text,
  sent_at timestamptz,
  send_provider_id text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index outreach_drafts_org_idx on public.outreach_drafts (organization_id, status, created_at desc);
create trigger trg_outreach_drafts_updated before update on public.outreach_drafts
  for each row execute function public.set_updated_at();

-- Unsubscribe / suppression list (anti-spam compliance).
create table public.email_suppressions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email extensions.citext not null,
  reason text not null check (reason in ('unsubscribed', 'bounced', 'complaint', 'manual', 'do_not_contact')),
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, email)
);

-- ---------------------------------------------------------------------------
-- Tasks, notes, attachments
-- ---------------------------------------------------------------------------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null,
  description text,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done', 'cancelled')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'critical')),
  due_at timestamptz,
  reminder_at timestamptz,
  reminder_sent_at timestamptz,
  assignee_id uuid references public.users (id) on delete set null,
  related_type text check (related_type in ('tender', 'award', 'crm_opportunity', 'crm_company', 'contractor', 'jv_opportunity', 'subcontracting_opportunity')),
  related_id uuid,
  created_by uuid references public.users (id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_org_status_idx on public.tasks (organization_id, status, due_at);
create index tasks_assignee_idx on public.tasks (assignee_id, status);
create index tasks_related_idx on public.tasks (related_type, related_id);
create trigger trg_tasks_updated before update on public.tasks
  for each row execute function public.set_updated_at();

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  related_type text not null check (related_type in ('tender', 'award', 'crm_opportunity', 'crm_company', 'crm_contact', 'contractor', 'jv_opportunity')),
  related_id uuid not null,
  body text not null check (length(body) <= 20000),
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notes_related_idx on public.notes (organization_id, related_type, related_id, created_at desc);
create trigger trg_notes_updated before update on public.notes
  for each row execute function public.set_updated_at();

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  related_type text not null,
  related_id uuid not null,
  filename text not null,
  mime_type text not null,
  byte_size bigint not null check (byte_size > 0 and byte_size <= 52428800),
  sha256 text not null,
  storage_path text not null,
  uploaded_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index attachments_related_idx on public.attachments (organization_id, related_type, related_id);

-- ---------------------------------------------------------------------------
-- Watchlists, saved searches
-- ---------------------------------------------------------------------------
create table public.watchlists (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  description text,
  owner_id uuid references public.users (id) on delete set null,
  is_shared boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name)
);
create trigger trg_watchlists_updated before update on public.watchlists
  for each row execute function public.set_updated_at();

create table public.watchlist_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  watchlist_id uuid not null references public.watchlists (id) on delete cascade,
  entity_type text not null check (entity_type in ('tender', 'award', 'contractor', 'procuring_entity', 'project', 'country', 'keyword')),
  entity_id uuid,
  value text,                    -- for country / keyword watches
  added_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (entity_id is not null or value is not null)
);
create unique index watchlist_items_unique on public.watchlist_items
  (watchlist_id, entity_type, coalesce(entity_id::text, value));

create table public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  name text not null,
  scope text not null default 'tenders' check (scope in ('tenders', 'awards', 'contractors')),
  query jsonb not null,
  alert_frequency text not null default 'none' check (alert_frequency in ('none', 'immediate', 'hourly', 'daily', 'weekly')),
  last_run_at timestamptz,
  last_result_count int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index saved_searches_user_idx on public.saved_searches (organization_id, user_id);
create trigger trg_saved_searches_updated before update on public.saved_searches
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  event_type text not null check (event_type in (
    'new_relevant_tender', 'high_match_opportunity', 'deadline_approaching', 'tender_amended',
    'deadline_extended', 'tender_cancelled', 'new_award', 'subcontracting_opportunity',
    'project_pipeline', 'new_partner', 'missing_documentation', 'crm_follow_up_due',
    'unattended_priority', 'source_failure', 'saved_search_results', 'daily_briefing', 'task_assigned')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  title text not null,
  body text,
  entity_type text,
  entity_id uuid,
  link_path text,                 -- internal path, never an external URL
  source_url text,
  source_published_at timestamptz,
  ingested_at timestamptz,
  dedup_key text not null,
  read_at timestamptz,
  email_status text not null default 'pending' check (email_status in ('pending', 'queued_digest', 'sent', 'skipped', 'failed')),
  created_at timestamptz not null default now(),
  unique (user_id, dedup_key)
);
create index notifications_user_idx on public.notifications (user_id, read_at, created_at desc);
create index notifications_email_idx on public.notifications (email_status, created_at) where email_status in ('pending', 'queued_digest');

create table public.notification_preferences (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  channel text not null check (channel in ('in_app', 'email', 'slack', 'telegram', 'whatsapp')),
  frequency text not null default 'daily' check (frequency in ('immediate', 'hourly', 'daily', 'weekly', 'off')),
  event_types text[] not null default '{}',   -- empty = all
  min_match_score numeric(5,2) not null default 60,
  destination text,                             -- webhook / chat id for optional integrations
  enabled boolean not null default true,
  last_digest_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id, channel)
);
create trigger trg_notification_prefs_updated before update on public.notification_preferences
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Uploaded documents (Document Intelligence workspace)
-- ---------------------------------------------------------------------------
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  tender_id uuid references public.tenders (id) on delete set null,
  purpose text not null default 'tender_document' check (purpose in
    ('tender_document', 'company_profile', 'certificate', 'reference', 'proposal', 'other')),
  title text not null,
  filename text not null,
  mime_type text not null,
  byte_size bigint not null check (byte_size > 0 and byte_size <= 52428800),
  sha256 text not null,
  storage_path text not null,
  status text not null default 'uploaded' check (status in
    ('uploaded', 'extracting', 'extracted', 'ocr_pending', 'failed', 'rejected')),
  status_detail text,
  language text,
  page_count int,
  char_count int,
  version_of uuid references public.documents (id) on delete set null,
  version_number int not null default 1,
  uploaded_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index documents_org_idx on public.documents (organization_id, created_at desc);
create unique index documents_dedupe_key on public.documents (organization_id, sha256);
create trigger trg_documents_updated before update on public.documents
  for each row execute function public.set_updated_at();

create table public.document_pages (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  document_id uuid not null references public.documents (id) on delete cascade,
  page_number int not null,
  content text not null,
  search_vector tsvector generated always as (to_tsvector('simple', public.immutable_unaccent(content))) stored,
  unique (document_id, page_number)
);
create index document_pages_search_idx on public.document_pages using gin (search_vector);

-- ---------------------------------------------------------------------------
-- Daily intelligence briefings
-- ---------------------------------------------------------------------------
create table public.daily_briefings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  briefing_date date not null,
  timezone text not null default 'Asia/Karachi',
  sections jsonb not null,           -- structured, record-grounded content
  narrative text,                    -- optional AI narrative (grounded in sections)
  generation_method text not null check (generation_method in ('rules', 'ai')),
  record_counts jsonb not null default '{}'::jsonb,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, briefing_date)
);
