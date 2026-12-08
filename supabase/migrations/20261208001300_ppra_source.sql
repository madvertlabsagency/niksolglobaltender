-- Pakistan federal PPRA e-Publish & Monitoring System (public active tenders listing).
insert into public.procurement_sources (key, name, organization_name, country_code, coverage_countries, official_website, source_type,
  api_endpoint, auth_requirements, license_name, license_url, permitted_use, redistribution_status, attribution_text, data_categories,
  refresh_frequency, sync_interval_minutes, rate_limit_per_minute, allowed_hosts, status, enabled, connector_key, connector_version,
  config, known_limitations, verification_notes)
values ('ppra_pk_active_tenders', 'PPRA Pakistan — Active Tenders (EPMS)', 'Public Procurement Regulatory Authority, Pakistan', 'PK', array['PK'],
  'https://epms.ppra.gov.pk/public/tenders/active-tenders', 'web_listing'::public.source_type,
  'https://epms.ppra.gov.pk/public/tenders/active-tenders', 'none', 'PPRA public website', 'https://ppra.gov.pk/',
  'Public listing of advertised federal tenders published by PPRA for open access. No login used.', 'internal_use_only'::public.redistribution_status,
  'Source: PPRA e-Publish & Monitoring System (epms.ppra.gov.pk).', array['tenders']::text[], 'Daily', 180, 10,
  array['epms.ppra.gov.pk']::text[], 'operational'::public.source_status, true, 'ppra_pk_active_tenders', '1.0.0', '{}'::jsonb,
  'Searches the listing by solar keywords (solar, PV, battery, inverter, net metering, BESS, renewable). Federal tenders only; provincial portals are separate.',
  '2026-12-08: keyword=solar returned 18 active federal tenders with tender number, organisation, closing date and time.')
on conflict (key) do update set enabled = true, status = 'operational', config = excluded.config, sync_interval_minutes = excluded.sync_interval_minutes;
