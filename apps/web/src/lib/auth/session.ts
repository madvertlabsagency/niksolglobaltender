import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "../env";
import { withSystem } from "../db";
import { LOCAL_COOKIE, verifyLocalToken } from "./local";
import { supabaseServer } from "./supabase";
import type { OrgRole } from "../rbac";

export const ORG_COOKIE = "ni_org";

export type AppUser = {
  id: string;
  email: string;
  full_name: string | null;
  is_platform_admin: boolean;
  timezone: string;
};
export type Membership = { organization_id: string; name: string; slug: string; role: OrgRole };
export type AppContext = { user: AppUser; memberships: Membership[]; org: Membership | null; role: OrgRole | null };

export const getSessionUserId = cache(async (): Promise<string | null> => {
  const e = env();
  if (e.AUTH_MODE === "local") {
    const store = await cookies();
    return verifyLocalToken(store.get(LOCAL_COOKIE)?.value);
  }
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser(); // validates the JWT with Supabase Auth
  return data.user?.id ?? null;
});

export const getContext = cache(async (): Promise<AppContext | null> => {
  const uid = await getSessionUserId();
  if (!uid) return null;
  const { user, memberships } = await withSystem(async (tx) => {
    // Supabase-invited users get an application profile on first sign-in.
    await tx`insert into public.users (id, email)
             select id, coalesce(email, id::text || '@unknown') from auth.users where id = ${uid}
             on conflict (id) do nothing`;
    await tx`update public.users set last_seen_at = now() where id = ${uid} and (last_seen_at is null or last_seen_at < now() - interval '5 minutes')`;
    const [user] = await tx`select id, email, full_name, is_platform_admin, timezone from public.users where id = ${uid}`;
    const memberships = await tx`
      select m.organization_id, o.name, o.slug, m.role::text as role
      from public.organization_members m join public.organizations o on o.id = m.organization_id
      where m.user_id = ${uid} and m.status = 'active' order by o.name`;
    return { user, memberships };
  });
  if (!user) return null;
  const store = await cookies();
  const wanted = store.get(ORG_COOKIE)?.value;
  const org = (memberships as unknown as Membership[]).find((m) => m.organization_id === wanted) ?? (memberships[0] as unknown as Membership) ?? null;
  return { user: user as unknown as AppUser, memberships: memberships as unknown as Membership[], org, role: org?.role ?? null };
});

export async function requireContext(): Promise<AppContext & { org: Membership; role: OrgRole }> {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  if (!ctx.org || !ctx.role) redirect("/no-organization");
  return ctx as AppContext & { org: Membership; role: OrgRole };
}
