-- How the company chooses its route to market. Set by the organization
-- (a business decision, not a verifiable fact), used by the matching engine.
alter table public.company_profiles
  add column if not exists bidding_strategy jsonb not null default '{}'::jsonb;

comment on column public.company_profiles.bidding_strategy is
  'Route policy: {home_direct, foreign_prime_requires_jv, subcontracting_open, supply_open, notes, updated_by, updated_at}';
