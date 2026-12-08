-- Tender application pipeline, threaded comments with @mentions, sharing settings.

create table public.tender_applications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  tender_id uuid not null references public.tenders(id) on delete cascade,
  status text not null default 'shortlisted' check (status in (
    'shortlisted', 'preparing', 'internal_review', 'submitted', 'waiting_result', 'won', 'lost', 'withdrawn', 'not_submitted')),
  owner_id uuid references public.users(id) on delete set null,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'critical')),
  bid_amount numeric check (bid_amount >= 0),
  currency char(3),
  submitted_at timestamptz,
  result_at timestamptz,
  outcome_note text check (length(outcome_note) <= 4000),
  position int not null default 0,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, tender_id)
);
create index tender_applications_org_status on public.tender_applications (organization_id, status, position);
create trigger tender_applications_updated before update on public.tender_applications for each row execute function public.set_updated_at();

create table public.tender_application_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  application_id uuid not null references public.tender_applications(id) on delete cascade,
  from_status text,
  to_status text not null,
  note text check (length(note) <= 2000),
  actor_id uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index tender_application_events_app on public.tender_application_events (application_id, created_at desc);

-- Notes become threaded comments with mentions.
alter table public.notes add column parent_id uuid references public.notes(id) on delete cascade;
alter table public.notes add column mentions uuid[] not null default '{}';
alter table public.notes add column edited_at timestamptz;
create index notes_related on public.notes (organization_id, related_type, related_id, created_at);

alter table public.notifications drop constraint notifications_event_type_check;
alter table public.notifications add constraint notifications_event_type_check check (event_type in (
  'new_relevant_tender', 'high_match_opportunity', 'deadline_approaching', 'tender_amended', 'deadline_extended', 'tender_cancelled', 'new_award',
  'subcontracting_opportunity', 'project_pipeline', 'new_partner', 'missing_documentation', 'crm_follow_up_due', 'unattended_priority',
  'source_failure', 'saved_search_results', 'daily_briefing', 'task_assigned', 'mention', 'comment', 'application_update'));

alter table public.tender_applications enable row level security;
alter table public.tender_application_events enable row level security;
grant select, insert, update, delete on public.tender_applications to authenticated;
grant select, insert on public.tender_application_events to authenticated;
create policy tender_applications_read on public.tender_applications for select to authenticated using (public.is_org_member(organization_id));
create policy tender_applications_insert on public.tender_applications for insert to authenticated with check (public.can_write_org(organization_id));
create policy tender_applications_update on public.tender_applications for update to authenticated using (public.can_write_org(organization_id)) with check (public.can_write_org(organization_id));
create policy tender_applications_delete on public.tender_applications for delete to authenticated using (public.has_org_role(organization_id, array['org_admin','bd_manager']::public.org_role[]));
create policy tender_application_events_read on public.tender_application_events for select to authenticated using (public.is_org_member(organization_id));
create policy tender_application_events_insert on public.tender_application_events for insert to authenticated with check (public.can_write_org(organization_id) and actor_id = auth.uid());

-- Comments: anyone who can write may post; only the author edits; author or managers delete.
drop policy if exists notes_update on public.notes;
drop policy if exists notes_delete on public.notes;
drop policy if exists notes_insert on public.notes;
create policy notes_insert on public.notes for insert to authenticated with check (public.can_write_org(organization_id) and created_by = auth.uid());
create policy notes_update on public.notes for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid() and public.can_write_org(organization_id));
create policy notes_delete on public.notes for delete to authenticated using (created_by = auth.uid() or public.has_org_role(organization_id, array['org_admin','bd_manager']::public.org_role[]));
