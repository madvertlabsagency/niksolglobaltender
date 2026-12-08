-- Private tenders entered by the team (newspaper adverts, invitations from universities,
-- hospitals, factories...). They live in the tenders table under a "manual" source so they
-- flow through matching, the pipeline and comments like any other tender.
insert into public.procurement_sources (key, name, organization_name, country_code, coverage_countries, official_website, source_type,
  auth_requirements, permitted_use, redistribution_status, attribution_text, data_categories, refresh_frequency, sync_interval_minutes,
  allowed_hosts, status, enabled, connector_key, connector_version, config, known_limitations, verification_notes)
values ('manual_private_tenders', 'Private tenders (entered by NIKSOL team)', 'NIKSOL Energy', 'PK', array['PK'], 'https://tender.niksolenergy.com',
  'document'::public.source_type, 'none', 'Entered by the team from newspaper adverts, invitations and buyer websites; each entry records its source.',
  'internal_use_only'::public.redistribution_status, 'Entered by NIKSOL team.', array['tenders']::text[], 'As entered', 10080,
  array[]::text[], 'operational'::public.source_status, false, 'manual', '1.0.0', '{}'::jsonb,
  'Not collected automatically.', 'Manual entry source.')
on conflict (key) do nothing;

alter table public.tenders add column if not exists entered_by uuid references public.users(id) on delete set null;

-- Residential and small-commercial solar leads: people who contact NIKSOL (quote form on the
-- website, WhatsApp, Facebook, referrals, walk-ins). Only data the person gave us is stored.
create table if not exists public.residential_leads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  full_name text not null,
  phone text not null,
  email text,
  city text,
  area text,
  property_type text not null default 'home' check (property_type in ('home', 'shop', 'office', 'factory', 'farm', 'school', 'other')),
  monthly_bill_pkr numeric(12, 0),
  system_size_kw numeric(8, 2),
  interest text not null default 'on_grid' check (interest in ('on_grid', 'hybrid', 'off_grid', 'net_metering', 'battery_only', 'solar_pump', 'not_sure')),
  channel text not null default 'website' check (channel in ('website', 'whatsapp', 'facebook', 'instagram', 'phone', 'referral', 'walk_in', 'other')),
  status text not null default 'new' check (status in ('new', 'contacted', 'site_survey', 'quoted', 'won', 'lost')),
  message text,
  notes text,
  consent boolean not null default false,
  assigned_to uuid references public.users(id) on delete set null,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists residential_leads_org_idx on public.residential_leads (organization_id, status, created_at desc);
alter table public.residential_leads enable row level security;
drop policy if exists residential_leads_members on public.residential_leads;
create policy residential_leads_members on public.residential_leads to authenticated
  using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id));
grant select, insert, update, delete on public.residential_leads to authenticated;
