-- NIKSOL INTELLIGENCE — Migration 0008
-- Cross-source corroboration of awards (e.g. a World Bank award notice and the
-- same contract in the Finances One awards dataset) and contractor statistics.

alter table public.contract_awards
  add column duplicate_of uuid references public.contract_awards (id) on delete set null,
  add column duplicate_reason text;
create index contract_awards_duplicate_idx on public.contract_awards (duplicate_of) where duplicate_of is not null;

-- Recompute derived contractor statistics (called by the worker after each sync).
create or replace function public.refresh_contractor_stats(p_ids uuid[] default null)
returns int language plpgsql as $$
declare n int;
begin
  with s as (
    select cas.contractor_id,
           count(distinct a.id) as award_count,
           count(distinct a.id) filter (where a.relevance_score >= 15) as relevant_count,
           sum(public.convert_to_usd(cas.amount, cas.currency, coalesce(a.award_date, a.contract_signing_date, current_date))) as usd,
           min(coalesce(a.award_date, a.contract_signing_date)) as first_d,
           max(coalesce(a.award_date, a.contract_signing_date)) as last_d,
           array_remove(array_agg(distinct a.country_code), null) as countries
    from public.contract_award_suppliers cas
    join public.contract_awards a on a.id = cas.award_id and a.duplicate_of is null and not a.is_demo
    where p_ids is null or cas.contractor_id = any (p_ids)
    group by cas.contractor_id)
  update public.contractors c set
    award_count = s.award_count, relevant_award_count = s.relevant_count, total_award_value_usd = s.usd,
    first_award_date = s.first_d, last_award_date = s.last_d, active_countries = s.countries::text[],
    industries = coalesce((
      select array_agg(distinct i) from public.contract_award_suppliers c2
      join public.contract_awards a2 on a2.id = c2.award_id and a2.duplicate_of is null
      cross join lateral unnest(a2.industries) i
      where c2.contractor_id = c.id), '{}')
  from s where s.contractor_id = c.id;
  get diagnostics n = row_count;
  return n;
end $$;
