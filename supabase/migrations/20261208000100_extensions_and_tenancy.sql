-- NIKSOL INTELLIGENCE — Migration 0001
-- Extensions, shared helpers, tenancy (organizations, users, memberships), settings, audit.
-- Compatible with Supabase (auth schema provided by Supabase) and with the local
-- auth shim in supabase/local/00_auth_shim.sql for development and tests.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists vector with schema extensions;
create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type public.org_role as enum (
  'org_admin',            -- e.g. NIKSOL Administrator
  'bd_manager',           -- Business Development Manager
  'procurement_analyst',  -- Procurement Analyst
  'sales_executive',      -- Sales Executive
  'viewer'                -- Read-only Viewer
);

create type public.member_status as enum ('active', 'invited', 'disabled');

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Immutable unaccent wrapper so it can be used in generated columns / indexes.
create or replace function public.immutable_unaccent(text)
returns text language sql immutable parallel safe strict
set search_path = extensions, public as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, $1)
$$;

-- Normalise organisation / company names for de-duplication.
-- Lower-case, strip accents, punctuation and common legal suffixes.
create or replace function public.normalize_org_name(name text)
returns text language sql immutable parallel safe as $$
  select nullif(btrim(regexp_replace(regexp_replace(regexp_replace(
    lower(public.immutable_unaccent(coalesce(name, ''))),
    '[^a-z0-9 ]+', ' ', 'g'),
    '\m(m s|messrs|the|co|company|corp|corporation|inc|incorporated|ltd|limited|llc|l l c|plc|pvt|private|pty|gmbh|sa|s a|sas|s a s|sarl|srl|spa|s p a|bv|nv|ag|jsc|ojsc|llp|lp|fze|fzco|wll|w l l|est|establishment|group|holdings?)\M',
    ' ', 'g'), '\s+', ' ', 'g')), '')
$$;

-- ---------------------------------------------------------------------------
-- Tenancy
-- ---------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  org_type text not null default 'client' check (org_type in ('client', 'platform')),
  logo_path text,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_organizations_updated before update on public.organizations
  for each row execute function public.set_updated_at();

-- Application user profile; one row per auth user.
create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  job_title text,
  avatar_path text,
  is_platform_admin boolean not null default false,
  default_organization_id uuid references public.organizations (id) on delete set null,
  locale text not null default 'en',
  timezone text not null default 'Asia/Karachi',
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index users_email_key on public.users (lower(email));
create trigger trg_users_updated before update on public.users
  for each row execute function public.set_updated_at();

create table public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  role public.org_role not null default 'viewer',
  status public.member_status not null default 'active',
  invited_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index organization_members_user_idx on public.organization_members (user_id);
create trigger trg_org_members_updated before update on public.organization_members
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Authorisation helpers (SECURITY DEFINER so policies can call them without
-- recursive RLS evaluation). search_path pinned to avoid hijacking.
-- ---------------------------------------------------------------------------
create or replace function public.current_user_id()
returns uuid language sql stable
set search_path = public, auth as $$
  select auth.uid()
$$;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer
set search_path = public, auth as $$
  select coalesce((select u.is_platform_admin from public.users u where u.id = auth.uid()), false)
$$;

create or replace function public.is_org_member(org uuid)
returns boolean language sql stable security definer
set search_path = public, auth as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = org and m.user_id = auth.uid() and m.status = 'active'
  ) or public.is_platform_admin()
$$;

create or replace function public.has_org_role(org uuid, roles public.org_role[])
returns boolean language sql stable security definer
set search_path = public, auth as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = org and m.user_id = auth.uid()
      and m.status = 'active' and m.role = any (roles)
  ) or public.is_platform_admin()
$$;

-- Roles allowed to create / edit working records (everyone except viewers).
create or replace function public.can_write_org(org uuid)
returns boolean language sql stable security definer
set search_path = public, auth as $$
  select public.has_org_role(org, array['org_admin','bd_manager','procurement_analyst','sales_executive']::public.org_role[])
$$;

-- ---------------------------------------------------------------------------
-- Settings and audit
-- ---------------------------------------------------------------------------
create table public.application_settings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade, -- null = platform-wide
  key text not null,
  value jsonb not null,
  description text,
  updated_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index application_settings_scope_key on public.application_settings
  (coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), key);
create trigger trg_app_settings_updated before update on public.application_settings
  for each row execute function public.set_updated_at();

create table public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid references public.organizations (id) on delete set null,
  actor_id uuid references public.users (id) on delete set null,
  actor_type text not null default 'user' check (actor_type in ('user', 'system', 'worker')),
  action text not null,
  entity_type text,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index audit_logs_org_created_idx on public.audit_logs (organization_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);

-- Audit logs are append-only.
create or replace function public.prevent_mutation()
returns trigger language plpgsql as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end $$;
create trigger trg_audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function public.prevent_mutation();
