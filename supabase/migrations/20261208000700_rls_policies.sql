-- NIKSOL INTELLIGENCE — Migration 0007
-- Row-level security. Model:
--   * Shared procurement intelligence (collected from official sources) is
--     readable by any authenticated user and writable only by the ingestion
--     worker (connection owner, bypasses RLS) or platform administrators.
--   * Tenant data (company profile, matches, CRM, documents...) is isolated by
--     organization_id. Viewers read; other roles write; admins manage.
--   * anon has no access to anything.

-- ---------------------------------------------------------------------------
-- Grants (explicit so the same migrations behave identically on Supabase and
-- on plain Postgres with the local auth shim).
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant usage on schema public to authenticated;
grant usage on schema extensions to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere in public.
-- ---------------------------------------------------------------------------
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Shared reference + procurement data: read for authenticated, write for platform admins.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'regions', 'countries', 'country_aliases', 'industries', 'keywords', 'procurement_codes',
    'funding_organizations', 'exchange_rates',
    'procurement_sources', 'source_permissions', 'source_sync_runs', 'source_schema_snapshots',
    'raw_source_records',
    'procuring_entities', 'procurement_projects', 'procurement_plans',
    'tenders', 'tender_versions', 'tender_amendments', 'tender_lots', 'tender_documents', 'tender_requirements',
    'contractors', 'contractor_aliases', 'contractor_contacts',
    'contract_awards', 'contract_award_suppliers', 'contracts'
  ] loop
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin())', t || '_admin_write', t);
  end loop;
end $$;

-- Operational internals: platform admins only.
create policy ingestion_errors_admin on public.ingestion_errors for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());
create policy job_queue_admin on public.job_queue for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- Tenancy
-- ---------------------------------------------------------------------------
create policy organizations_read on public.organizations for select to authenticated
  using (public.is_org_member(id));
create policy organizations_update on public.organizations for update to authenticated
  using (public.has_org_role(id, array['org_admin']::public.org_role[]))
  with check (public.has_org_role(id, array['org_admin']::public.org_role[]));
create policy organizations_platform on public.organizations for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

create or replace function public.shares_org_with(other uuid)
returns boolean language sql stable security definer
set search_path = public, auth as $$
  select exists (
    select 1 from public.organization_members a
    join public.organization_members b on a.organization_id = b.organization_id
    where a.user_id = auth.uid() and b.user_id = other and a.status = 'active'
  )
$$;

create policy users_read on public.users for select to authenticated
  using (id = auth.uid() or public.shares_org_with(id) or public.is_platform_admin());
create policy users_update_self on public.users for update to authenticated
  using (id = auth.uid() or public.is_platform_admin())
  with check (id = auth.uid() or public.is_platform_admin());

-- Block privilege escalation through profile edits.
create or replace function public.guard_user_privileges()
returns trigger language plpgsql security definer
set search_path = public, auth as $$
begin
  if auth.uid() is not null and not public.is_platform_admin() then
    if new.is_platform_admin is distinct from old.is_platform_admin
       or new.email is distinct from old.email
       or new.id is distinct from old.id then
      raise exception 'not allowed to change privileged user fields' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger trg_users_guard before update on public.users
  for each row execute function public.guard_user_privileges();

create policy members_read on public.organization_members for select to authenticated
  using (public.is_org_member(organization_id));
create policy members_manage on public.organization_members for all to authenticated
  using (public.has_org_role(organization_id, array['org_admin']::public.org_role[]))
  with check (public.has_org_role(organization_id, array['org_admin']::public.org_role[]));

create policy settings_read on public.application_settings for select to authenticated
  using (organization_id is null or public.is_org_member(organization_id));
create policy settings_write on public.application_settings for all to authenticated
  using (case when organization_id is null then public.is_platform_admin()
              else public.has_org_role(organization_id, array['org_admin']::public.org_role[]) end)
  with check (case when organization_id is null then public.is_platform_admin()
              else public.has_org_role(organization_id, array['org_admin']::public.org_role[]) end);

create policy audit_read on public.audit_logs for select to authenticated
  using (public.is_platform_admin()
         or (organization_id is not null and public.has_org_role(organization_id, array['org_admin']::public.org_role[])));
create policy audit_insert on public.audit_logs for insert to authenticated
  with check (actor_id = auth.uid() and (organization_id is null or public.is_org_member(organization_id)));

-- ---------------------------------------------------------------------------
-- Tenant tables: members read, writers write, managers delete.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'opportunity_matches', 'eligibility_assessments', 'bid_decisions', 'subcontracting_opportunities',
    'partner_profiles', 'joint_venture_opportunities', 'ai_analyses',
    'crm_companies', 'crm_contacts', 'crm_opportunities', 'crm_activities',
    'outreach_sequences', 'outreach_drafts', 'email_suppressions',
    'tasks', 'notes', 'attachments', 'watchlists', 'watchlist_items',
    'documents', 'document_pages', 'daily_briefings'
  ] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_org_member(organization_id))', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_write_org(organization_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.can_write_org(organization_id)) with check (public.can_write_org(organization_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.has_org_role(organization_id, array[''org_admin'',''bd_manager'']::public.org_role[]))', t || '_delete', t);
  end loop;
end $$;

-- Company profile data is confidential and edited by admins / BD managers only.
do $$
declare t text;
begin
  foreach t in array array[
    'company_profiles', 'company_capabilities', 'company_certifications',
    'company_project_references', 'company_exclusions'
  ] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_org_member(organization_id))', t || '_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.has_org_role(organization_id, array[''org_admin'',''bd_manager'']::public.org_role[])) with check (public.has_org_role(organization_id, array[''org_admin'',''bd_manager'']::public.org_role[]))', t || '_manage', t);
  end loop;
end $$;

-- Personal records.
create policy notifications_own on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_own_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy notification_prefs_own on public.notification_preferences for all to authenticated
  using (user_id = auth.uid() and public.is_org_member(organization_id))
  with check (user_id = auth.uid() and public.is_org_member(organization_id));

create policy saved_searches_own on public.saved_searches for all to authenticated
  using (user_id = auth.uid() and public.is_org_member(organization_id))
  with check (user_id = auth.uid() and public.is_org_member(organization_id));

create policy ai_usage_read on public.ai_usage_logs for select to authenticated
  using (public.is_platform_admin()
         or (organization_id is not null and public.has_org_role(organization_id, array['org_admin']::public.org_role[])));

-- Embeddings: shared rows readable by all, tenant rows by members.
create policy embeddings_read on public.embeddings for select to authenticated
  using (organization_id is null or public.is_org_member(organization_id));

-- ---------------------------------------------------------------------------
-- Supabase Storage bucket (only when running on Supabase). Files are always
-- accessed through the server with short-lived signed URLs.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('documents', 'documents', false, 52428800)
    on conflict (id) do nothing;
  end if;
end $$;
