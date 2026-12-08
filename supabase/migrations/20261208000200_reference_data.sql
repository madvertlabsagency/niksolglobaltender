-- NIKSOL INTELLIGENCE — Migration 0002
-- Reference data: regions, countries (with aliases), industries, multilingual
-- keywords, procurement codes, funding organisations, exchange rates.

create table public.regions (
  code text primary key,
  name text not null,
  sort_order int not null default 0
);

create table public.countries (
  code char(2) primary key,                 -- ISO 3166-1 alpha-2
  code3 char(3),
  name text not null,
  official_name text,
  region_code text references public.regions (code),
  priority_tier smallint check (priority_tier between 1 and 4), -- 1 GCC, 2 Africa, 3 Central Asia, 4 South/SE Asia
  is_target boolean not null default false,  -- part of NIKSOL target geography
  collection_enabled boolean not null default false, -- admin toggle: collect + show
  currency_code char(3),
  languages text[] not null default '{}',
  timezone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index countries_region_idx on public.countries (region_code);
create trigger trg_countries_updated before update on public.countries
  for each row execute function public.set_updated_at();

-- Source-specific spellings ("Kyrgyz Republic", "Turkiye", "Tanzania, United Republic of").
create table public.country_aliases (
  alias_normalized text primary key,
  country_code char(2) not null references public.countries (code) on delete cascade,
  alias text not null
);

create table public.industries (
  code text primary key,
  name text not null,
  parent_code text references public.industries (code),
  description text,
  cpv_codes text[] not null default '{}',
  unspsc_codes text[] not null default '{}',
  is_core boolean not null default true,    -- in NIKSOL's priority list
  requires_energy_context boolean not null default false, -- generic terms (EPC, feasibility) only count with energy context
  subcontract_category boolean not null default false,    -- usable as a subcontracting work package
  sort_order int not null default 0
);

create table public.keywords (
  id uuid primary key default gen_random_uuid(),
  industry_code text not null references public.industries (code) on delete cascade,
  term text not null,
  language char(2) not null default 'en',
  match_type text not null default 'phrase' check (match_type in ('phrase', 'word', 'prefix')),
  weight numeric(4,2) not null default 1.0, -- contribution to relevance
  is_negative boolean not null default false, -- excludes false positives ("solar plexus")
  created_at timestamptz not null default now(),
  unique (industry_code, term, language)
);
create index keywords_language_idx on public.keywords (language);

create table public.procurement_codes (
  scheme text not null check (scheme in ('cpv', 'unspsc', 'source')),
  code text not null,
  description text not null,
  industry_code text references public.industries (code) on delete set null,
  primary key (scheme, code)
);

create table public.funding_organizations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  org_type text not null check (org_type in ('multilateral', 'bilateral', 'government', 'private', 'other')),
  website text,
  country_code char(2) references public.countries (code),
  created_at timestamptz not null default now()
);

-- Documented exchange rates. Monetary values are always stored in their
-- original currency; conversions reference a specific dated rate.
create table public.exchange_rates (
  id bigint generated always as identity primary key,
  base_currency char(3) not null default 'EUR',
  currency char(3) not null,
  rate numeric(20, 10) not null check (rate > 0), -- units of currency per 1 base
  rate_date date not null,
  source text not null,          -- e.g. 'ECB euro foreign exchange reference rates'
  source_url text,
  created_at timestamptz not null default now(),
  unique (base_currency, currency, rate_date, source)
);
create index exchange_rates_lookup_idx on public.exchange_rates (currency, rate_date desc);

-- Convert an amount to USD with the latest documented rate on or before p_as_of.
-- Uses official USD pegs (base USD) first, then ECB reference rates (base EUR).
-- Returns null when no documented rate is available (never guesses).
create or replace function public.convert_to_usd(p_amount numeric, p_currency text, p_as_of date default current_date)
returns numeric language plpgsql stable as $$
declare
  v_cur text := upper(p_currency);
  v_peg numeric;
  v_usd numeric;
  v_rate numeric;
begin
  if p_amount is null or p_currency is null then return null; end if;
  if v_cur = 'USD' then return p_amount; end if;
  select r.rate into v_peg from public.exchange_rates r
    where r.base_currency = 'USD' and r.currency = v_cur and r.rate_date <= p_as_of
    order by r.rate_date desc limit 1;
  if v_peg is not null then return round(p_amount / v_peg, 2); end if;
  select r.rate into v_usd from public.exchange_rates r
    where r.base_currency = 'EUR' and r.currency = 'USD' and r.rate_date <= p_as_of
      and r.rate_date >= p_as_of - 14
    order by r.rate_date desc limit 1;
  if v_usd is null then return null; end if;
  if v_cur = 'EUR' then return round(p_amount * v_usd, 2); end if;
  select r.rate into v_rate from public.exchange_rates r
    where r.base_currency = 'EUR' and r.currency = v_cur and r.rate_date <= p_as_of
      and r.rate_date >= p_as_of - 14
    order by r.rate_date desc limit 1;
  if v_rate is null then return null; end if;
  return round(p_amount / v_rate * v_usd, 2);
end $$;
