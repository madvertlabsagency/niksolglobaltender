-- Tighter solar rule: batteries or inverters alone (vehicle batteries, AC inverters, UPS) are not
-- solar work; they count only together with storage or each other. "Non-solar" never counts.
create or replace function public.is_solar_title(t text) returns boolean
language sql immutable parallel safe as $$
  select regexp_replace(coalesce(t, ''), 'non[- ]?solar', ' ', 'gi')
    ~* '(solar|photo ?volta|\mpv\M|\mspv\M|\mbess\M|net[- ]?meter|solari[sz]|off[- ]?grid|mini[- ]?grid|renewable energy|energy storage|battery storage|sol[a-z]*aire|fotovolta|inverter.{0,60}batter|batter.{0,60}inverter|lithium.{0,40}(storage|bank))'
$$;

update public.tenders set relevance_score = 0
 where coalesce(relevance_score, 0) > 0 and not public.is_solar_title(coalesce(title, '') || ' ' || coalesce(title_original, ''));
update public.contract_awards set relevance_score = 0
 where coalesce(relevance_score, 0) > 0 and not public.is_solar_title(title);
delete from public.opportunity_matches m using public.tenders t
 where t.id = m.tender_id and coalesce(t.relevance_score, 0) < 15 and m.user_status in ('new', 'reviewed', 'dismissed');
