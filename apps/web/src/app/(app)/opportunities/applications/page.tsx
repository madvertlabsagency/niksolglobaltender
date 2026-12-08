import Link from "next/link";
import { requireContext } from "@/lib/auth/session";
import { withUser } from "@/lib/db";
import { can } from "@/lib/rbac";
import { PageHeader, Stat } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { Button } from "@/components/ui/button";
import { ApplicationBoard, type AppCard } from "@/components/opportunity/application-board";

export const metadata = { title: "Tender applications" };

export default async function ApplicationsPage() {
  const ctx = await requireContext();
  const orgId = ctx.org.organization_id;
  const cards = await withUser(ctx.user.id, (tx) => tx`
    select a.tender_id, a.status, t.title, t.country_code, t.deadline_at, coalesce(u.full_name, u.email) as owner, m.total_score, t.estimated_value, t.currency,
      (select count(*)::int from public.notes n where n.organization_id = ${orgId} and n.related_type = 'tender' and n.related_id = t.id) as comments
    from public.tender_applications a join public.tenders t on t.id = a.tender_id
    left join public.users u on u.id = a.owner_id
    left join public.opportunity_matches m on m.tender_id = t.id and m.organization_id = ${orgId}
    where a.organization_id = ${orgId} order by t.deadline_at asc nulls last`) as unknown as AppCard[];
  const count = (s: string[]) => cards.filter((c) => s.includes(c.status)).length;
  const decided = count(["won", "lost"]);
  return (
    <div>
      <PageHeader eyebrow="Opportunity Engine" title="Tender applications"
        description="Track every bid from shortlist to result. Drag cards between stages, or use the selector on each card. Every move is logged and the team is notified."
        actions={<Button asChild size="sm"><Link href="/tenders?status=upcoming,published,open,amended,closing_soon&sort=score">Find tenders to add</Link></Button>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="In pipeline" value={cards.length} />
        <Stat label="Preparing" value={count(["preparing", "internal_review"])} />
        <Stat label="Applied / waiting" value={count(["submitted", "waiting_result"])} />
        <Stat label="Won" value={count(["won"])} />
        <Stat label="Win rate" value={decided ? `${Math.round((count(["won"]) / decided) * 100)}%` : "—"} hint={decided ? `${decided} decided` : "No results yet"} />
      </div>
      {cards.length ? <ApplicationBoard cards={cards} canWrite={can(ctx.role, "write", ctx.user.is_platform_admin)} now={new Date().toISOString()} />
        : <EmptyState title="No tenders in the application pipeline yet" description="Open any tender and choose a stage under “Application pipeline”, e.g. Shortlisted." />}
    </div>
  );
}
