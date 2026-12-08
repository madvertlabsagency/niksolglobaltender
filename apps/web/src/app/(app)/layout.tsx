import { requireContext } from "@/lib/auth/session";
import { signOut, switchOrg } from "@/lib/auth/actions";
import { withUser } from "@/lib/db";
import { ROLE_LABELS, can } from "@/lib/rbac";
import { AppShell } from "@/components/shell/app-shell";
import { NAV } from "@/components/shell/nav";
import { PriorityBanner } from "@/components/shell/priority-banner";
import { priorityHeadlines } from "@/lib/queries/priority";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext();
  const { n, headline } = await withUser(ctx.user.id, async (tx) => {
    const [{ n }] = await tx`select count(*)::int as n from public.notifications
      where user_id = ${ctx.user.id} and organization_id = ${ctx.org.organization_id} and read_at is null`;
    return { n: n as number, headline: await priorityHeadlines(tx, ctx.org.organization_id) };
  });
  const isAdmin = can(ctx.role, "settings.manage", ctx.user.is_platform_admin);
  const sections = NAV.map((s) =>
    s.key !== "admin" || isAdmin ? s : { ...s, items: s.items.filter((i) => ["/admin/sources", "/admin/data-quality", "/admin/notifications"].includes(i.href)) },
  );
  return (
    <AppShell
      sections={sections}
      orgName={ctx.org.name}
      orgs={ctx.memberships.map((m) => ({ id: m.organization_id, name: m.name }))}
      currentOrgId={ctx.org.organization_id}
      userLabel={ctx.user.full_name || ctx.user.email}
      roleLabel={ctx.user.is_platform_admin ? `${ROLE_LABELS[ctx.role]} · Platform admin` : ROLE_LABELS[ctx.role]}
      unread={n}
      switchOrg={switchOrg}
      signOut={signOut}
      banner={<PriorityBanner items={headline.rows as never} activeCount={headline.activeCount} now={new Date().toISOString()} />}
    >
      {children}
    </AppShell>
  );
}
