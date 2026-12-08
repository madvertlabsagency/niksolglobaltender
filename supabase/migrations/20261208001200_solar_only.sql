-- NIKSOL only bids solar work: a notice counts as relevant only when its title names solar,
-- PV, battery storage, inverters, net metering or off/mini-grid scope. Everything else
-- (cables-only, stationery, roads, general electrical) keeps its tags but drops to relevance 0.
create or replace function public.is_solar_title(t text) returns boolean
language sql immutable parallel safe as $$
  select coalesce(t, '') ~* '(solar|photo ?volta|\mpv\M|\mspv\M|\mbess\M|batter(y|ies)|lithium|inverter|net[- ]?meter|solari[sz]|off[- ]?grid|on[- ]?grid|mini[- ]?grid|hybrid (power|energy|system)|renewable|sol[a-z]*aire|fotovolta)'
$$;

update public.tenders set relevance_score = 0
 where coalesce(relevance_score, 0) > 0 and not public.is_solar_title(coalesce(title, '') || ' ' || coalesce(title_original, ''));
update public.contract_awards set relevance_score = 0
 where coalesce(relevance_score, 0) > 0 and not public.is_solar_title(title);
delete from public.opportunity_matches m using public.tenders t
 where t.id = m.tender_id and coalesce(t.relevance_score, 0) < 15 and m.user_status in ('new', 'reviewed', 'dismissed');
