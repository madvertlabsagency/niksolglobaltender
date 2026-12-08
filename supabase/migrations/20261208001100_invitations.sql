-- Invitations: an administrator records an email and role; when a login with
-- that email is created in Supabase Auth (dashboard "Add user", or an invite
-- email), the trigger below creates the profile and the membership.
create table if not exists public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null,
  role public.org_role not null default 'viewer',
  is_platform_admin boolean not null default false,
  full_name text,
  invited_by uuid references public.users (id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists organization_invitations_pending
  on public.organization_invitations (organization_id, lower(email)) where accepted_at is null;

alter table public.organization_invitations enable row level security;
drop policy if exists organization_invitations_admin on public.organization_invitations;
create policy organization_invitations_admin on public.organization_invitations to authenticated
  using (public.has_org_role(organization_id, array['org_admin'::public.org_role]))
  with check (public.has_org_role(organization_id, array['org_admin'::public.org_role]));

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer
set search_path = public, auth as $$
declare inv record; first_org uuid;
begin
  insert into public.users (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'))
  on conflict (id) do nothing;
  for inv in select * from public.organization_invitations
             where lower(email) = lower(new.email) and accepted_at is null order by created_at loop
    insert into public.organization_members (organization_id, user_id, role, status, invited_by)
    values (inv.organization_id, new.id, inv.role, 'active', inv.invited_by)
    on conflict (organization_id, user_id) do update set role = excluded.role, status = 'active';
    update public.organization_invitations set accepted_at = now() where id = inv.id;
    if inv.is_platform_admin then update public.users set is_platform_admin = true where id = new.id; end if;
    if inv.full_name is not null then update public.users set full_name = coalesce(full_name, inv.full_name) where id = new.id; end if;
    first_org := coalesce(first_org, inv.organization_id);
  end loop;
  if first_org is not null then update public.users set default_organization_id = first_org where id = new.id and default_organization_id is null; end if;
  return new;
end $$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();
