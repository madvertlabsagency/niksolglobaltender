-- NIKSOL INTELLIGENCE — Migration 0003
-- Source registry, permissions/licensing, sync runs, immutable raw records,
-- dead-letter queue, schema snapshots and a Postgres-backed job queue.

create type public.source_status as enum (
  'operational', 'degraded', 'delayed', 'under_investigation',
  'authentication_required', 'restricted', 'disabled', 'failed'
);

create type public.source_type as enum (
  'api', 'open_data_download', 'ocds_api', 'ocds_bulk', 'rss',
  'web_listing', 'document', 'email_feed', 'licensed_feed'
);

create type public.redistribution_status as enum (
  'permitted', 'attribution_required', 'internal_use_only', 'not_permitted', 'unknown'
);

create table public.procurement_sources (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9_]+$'),
  name text not null,
  organization_name text not null,          -- publisher, e.g. 'World Bank'
  country_code char(2) references public.countries (code), -- null for multilateral
  coverage_countries text[] not null default '{}',          -- ISO2; empty = global
  official_website text not null,
  source_type public.source_type not null,
  api_endpoint text,
  documentation_url text,
  auth_requirements text not null default 'none',
  license_name text,
  license_url text,
  permitted_use text,
  redistribution_status public.redistribution_status not null default 'unknown',
  attribution_text text,
  data_categories text[] not null default '{}', -- tenders, awards, contracts, plans, projects
  refresh_frequency text,                        -- publisher's stated cadence
  sync_interval_minutes int not null default 360 check (sync_interval_minutes >= 15),
  rate_limit_per_minute int not null default 30 check (rate_limit_per_minute between 1 and 600),
  allowed_hosts text[] not null default '{}',   -- SSRF allowlist for this connector
  status public.source_status not null default 'under_investigation',
  status_reason text,
  enabled boolean not null default false,
  connector_key text,                            -- python connector implementing it
  connector_version text,
  config jsonb not null default '{}'::jsonb,
  checkpoint jsonb not null default '{}'::jsonb, -- pagination cursor / incremental watermark
  last_successful_run_at timestamptz,
  last_attempted_run_at timestamptz,
  next_run_at timestamptz,
  total_records_collected bigint not null default 0,
  new_records_last_run int not null default 0,
  updated_records_last_run int not null default 0,
  failure_count int not null default 0,          -- consecutive failures
  average_response_ms int,
  data_quality_score numeric(5,2),               -- 0-100
  known_limitations text,
  verification_notes text,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_sources_updated before update on public.procurement_sources
  for each row execute function public.set_updated_at();

-- Licence / permission evidence for each source (one row per reviewed document).
create table public.source_permissions (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.procurement_sources (id) on delete cascade,
  permission_type text not null check (permission_type in
    ('license', 'terms_of_use', 'robots', 'api_terms', 'written_authorization', 'commercial_license')),
  summary text not null,
  evidence_url text,
  allows_automated_access boolean,
  allows_commercial_use boolean,
  allows_redistribution boolean,
  requires_attribution boolean,
  reviewed_by text,
  reviewed_at timestamptz not null default now(),
  notes text
);
create index source_permissions_source_idx on public.source_permissions (source_id);

create table public.source_sync_runs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.procurement_sources (id) on delete cascade,
  run_type text not null default 'incremental' check (run_type in ('incremental', 'backfill', 'manual', 'test')),
  trigger_type text not null default 'schedule' check (trigger_type in ('schedule', 'manual', 'api', 'cli')),
  triggered_by uuid references public.users (id) on delete set null,
  status text not null default 'running' check (status in ('queued', 'running', 'succeeded', 'partial', 'failed', 'cancelled')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  records_fetched int not null default 0,
  records_new int not null default 0,
  records_updated int not null default 0,
  records_unchanged int not null default 0,
  records_skipped int not null default 0,     -- out of configured scope
  records_failed int not null default 0,
  pages_fetched int not null default 0,
  http_requests int not null default 0,
  avg_response_ms int,
  checkpoint_before jsonb,
  checkpoint_after jsonb,
  schema_changes jsonb,
  error_message text,
  error_details jsonb,
  worker_id text,
  connector_version text,
  log jsonb not null default '[]'::jsonb
);
create index source_sync_runs_source_idx on public.source_sync_runs (source_id, started_at desc);
create index source_sync_runs_status_idx on public.source_sync_runs (status) where status in ('queued', 'running');

-- Immutable raw evidence. Each distinct payload version is a new row.
create table public.raw_source_records (
  id bigint generated always as identity primary key,
  source_id uuid not null references public.procurement_sources (id) on delete restrict,
  source_record_id text not null,
  record_type text not null,       -- tender_notice, award, release, plan, project
  content_hash text not null,      -- sha256 of canonical JSON payload
  payload jsonb not null,
  source_url text,
  source_published_at timestamptz,
  fetched_at timestamptz not null default now(),
  sync_run_id uuid references public.source_sync_runs (id) on delete set null,
  schema_fingerprint text,
  unique (source_id, source_record_id, content_hash)
);
create index raw_source_records_lookup_idx on public.raw_source_records (source_id, source_record_id, fetched_at desc);

create or replace function public.raw_records_guard()
returns trigger language plpgsql as $$
begin
  -- Only an explicit, audited retention job may delete raw evidence.
  if tg_op = 'DELETE' and current_setting('niksol.allow_raw_delete', true) = 'on' then
    return old;
  end if;
  raise exception 'raw_source_records is immutable' using errcode = '42501';
end $$;
create trigger trg_raw_records_immutable before update or delete on public.raw_source_records
  for each row execute function public.raw_records_guard();

-- Schema snapshots for change detection (set of JSON paths + types per record type).
create table public.source_schema_snapshots (
  id bigint generated always as identity primary key,
  source_id uuid not null references public.procurement_sources (id) on delete cascade,
  record_type text not null,
  fingerprint text not null,
  field_paths text[] not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  sample_count int not null default 1,
  unique (source_id, record_type, fingerprint)
);

-- Dead-letter queue for records that failed parsing / normalisation.
create table public.ingestion_errors (
  id bigint generated always as identity primary key,
  source_id uuid not null references public.procurement_sources (id) on delete cascade,
  sync_run_id uuid references public.source_sync_runs (id) on delete set null,
  source_record_id text,
  stage text not null check (stage in ('fetch', 'parse', 'normalize', 'persist', 'link', 'classify')),
  error_message text not null,
  error_type text,
  payload jsonb,
  attempts int not null default 1,
  status text not null default 'open' check (status in ('open', 'retrying', 'resolved', 'ignored')),
  created_at timestamptz not null default now(),
  last_attempt_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index ingestion_errors_open_idx on public.ingestion_errors (source_id, status, created_at desc);

-- Postgres-backed job queue (claim with FOR UPDATE SKIP LOCKED).
create table public.job_queue (
  id uuid primary key default gen_random_uuid(),
  job_type text not null check (job_type in (
    'source_sync', 'source_backfill', 'source_test', 'post_ingest', 'match_recompute',
    'notification_digest', 'daily_briefing', 'deadline_scan', 'document_ocr',
    'contractor_enrichment', 'exchange_rates'
  )),
  organization_id uuid references public.organizations (id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'dead', 'cancelled')),
  priority int not null default 100,          -- lower = sooner
  run_after timestamptz not null default now(),
  attempts int not null default 0,
  max_attempts int not null default 5,
  idempotency_key text unique,
  locked_by text,
  locked_at timestamptz,
  last_error text,
  result jsonb,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index job_queue_ready_idx on public.job_queue (priority, run_after) where status = 'queued';
create index job_queue_type_idx on public.job_queue (job_type, status);
