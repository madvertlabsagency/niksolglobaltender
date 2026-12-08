import Link from "next/link";
import { requireContext } from "@/lib/auth/session";
import { withUser } from "@/lib/db";
import { EFFECTIVE_STATUS } from "@/lib/queries/tenders";
import { priorityHeadlines } from "@/lib/queries/priority";
import { stageLabel } from "@/lib/applications";
import { PageHeader, Stat } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { Deadline, Flag, ScoreBar } from "@/components/data/display";
import { formatNumber, humanize, relativeTime, truncate } from "@/lib/utils";

export const metadata = { title: "Executive overview" };
const ACTIVE = "('open', 'closing_soon', 'published', 'amended', 'upcoming')";
const ROUTE_LABEL: Record<string, string> = { direct_bid: "Direct bid", jv: "JV", subcontract: "Subcontract", supply: "Supply" };

export default async function Dashboard() {
  const ctx = await requireContext();
  const orgId = ctx.org.organization_id;
  const now = new Date();
  const d = await withUser(ctx.user.id, async (tx) => {
    const status = tx.unsafe(EFFECTIVE_STATUS());
    const [k] = await tx`
      select
        count(*) filter (where ${status} in ${tx.unsafe(ACTIVE)} and coalesce(t.relevance_score, 0) >= 15)::int as active,
        count(*) filter (where ${status} in ${tx.unsafe(ACTIVE)} and t.country_code = 'PK')::int as pk_active,
        count(*) filter (where t.first_seen_at > now() - interval '48 hours' and coalesce(t.relevance_score, 0) >= 15)::int as new48,
        count(*) filter (where ${status} in ${tx.unsafe(ACTIVE)} and t.deadline_at between now() and now() + interval '14 days' and coalesce(t.relevance_score, 0) >= 15)::int as closing14
      from public.tenders t where t.duplicate_of is null and t.is_demo = false`;
    const [a] = await tx`select count(*)::int as n, count(*) filter (where status in ('submitted', 'waiting_result'))::int as waiting from public.tender_applications where organization_id = ${orgId}`;
    const [aw] = await tx`select count(*)::int as n from public.contract_awards where duplicate_of is null and coalesce(relevance_score, 0) >= 15 and award_date > current_date - 30`;
    const top = await tx`
      select t.id, t.title, t.country_code, c.name as country_name, t.deadline_at, t.deadline_is_date_only, t.deadline_timezone, m.total_score, m.best_route
      from public.opportunity_matches m join public.tenders t on t.id = m.tender_id left join public.countries c on c.code = t.country_code
      where m.organization_id = ${orgId} and not m.disqualified and m.best_route <> 'none' and ${status} in ${tx.unsafe(ACTIVE)} and (t.deadline_at is null or t.deadline_at > now())
      order by m.total_score desc limit 8`;
    const closing = await tx`
      select t.id, t.title, t.country_code, c.name as country_name, t.deadline_at, t.deadline_is_date_only, t.deadline_timezone, m.total_score
      from public.tenders t left join public.countries c on c.code = t.country_code left join public.opportunity_matches m on m.tender_id = t.id and m.organization_id = ${orgId}
      where t.duplicate_of is null and t.is_demo = false and coalesce(t.relevance_score, 0) >= 15 and t.deadline_at between now() and now() + interval '14 days'
        and ${status} in ${tx.unsafe(ACTIVE)}
      order by t.deadline_at limit 6`;
    const moves = await tx`
      select e.created_at, e.to_status, t.id, t.title, coalesce(u.full_name, u.email) as who
      from public.tender_application_events e join public.tender_applications ap on ap.id = e.application_id join public.tenders t on t.id = ap.tender_id
      left join public.users u on u.id = e.actor_id where ap.organization_id = ${orgId} order by e.created_at desc limit 6`;
    const routes = await tx`
      select m.best_route, count(*)::int as n from public.opportunity_matches m join public.tenders t on t.id = m.tender_id
      where m.organization_id = ${orgId} and not m.disqualified and m.best_route <> 'none' and ${status} in ${tx.unsafe(ACTIVE)} group by 1 order by 2 desc`;
    const pk = await priorityHeadlines(tx, orgId, "PK", 3);
    const [svc] = await tx`select count(*)::int as n from public.company_capabilities where organization_id = ${orgId}`;
    return { k, a, aw, top, closing, moves, routes, pk, services: svc.n as number };
  });
  const iso = now.toISOString();
  const pkHour = (now.getUTCHours() + 5) % 24; // Pakistan Standard Time, UTC+5
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Command Center" title={`Good ${pkHour < 12 ? "morning" : pkHour < 17 ? "afternoon" : "evening"}, ${ctx.user.full_name?.split(" ")[0] ?? "team"}`}
        description="What needs attention today across Pakistan and NIKSOL's international markets."
        actions={<Button asChild size="sm"><Link href="/opportunities">Open NIKSOL matches</Link></Button>} />
      {d.services === 0 ? (
        <Card className="border-amber-500/40"><CardBody className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>No services are selected in the company profile, so matching cannot work yet.</span>
          <Button asChild size="sm" variant="brand"><Link href="/tools/company-profile">Set up NIKSOL services</Link></Button>
        </CardBody></Card>
      ) : null}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Pakistan active" value={formatNumber(d.k.pk_active)} hint={<Link className="underline" href="/tenders?country=PK&status=upcoming,published,open,amended,closing_soon">View</Link>} />
        <Stat label="Relevant active" value={formatNumber(d.k.active)} hint="All monitored countries" />
        <Stat label="New in 48h" value={formatNumber(d.k.new48)} hint={<Link className="underline" href="/dashboard/today">View</Link>} />
        <Stat label="Closing in 14 days" value={formatNumber(d.k.closing14)} hint={<Link className="underline" href="/dashboard/deadlines">View</Link>} />
        <Stat label="In bid pipeline" value={formatNumber(d.a.n)} hint={`${d.a.waiting} waiting for result`} />
        <Stat label="Awards, last 30 days" value={formatNumber(d.aw.n)} hint="Subcontracting leads" />
      </div>

      <div className="grid gap-4 xl:grid-cols-3 [&>*]:min-w-0">
        <Card className="xl:col-span-2">
          <CardHeader title="Top opportunities for NIKSOL" description="Open tenders ranked by match score, with the recommended route." action={<Link className="text-xs font-semibold text-emerald-700 dark:text-emerald-300" href="/opportunities">All matches →</Link>} />
          <CardBody className="p-0">
            {d.top.length ? (
              <ul className="divide-y divide-border">
                {d.top.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                    <Flag code={r.country_code} name={r.country_name} />
                    <div className="min-w-0 flex-1">
                      <Link href={`/tenders/${r.id}`} className="line-clamp-2 text-sm font-medium hover:underline">{r.title}</Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                        <Badge tone={r.best_route === "direct_bid" ? "accent" : r.best_route === "jv" ? "info" : "neutral"}>{ROUTE_LABEL[r.best_route] ?? humanize(r.best_route)}</Badge>
                        <Deadline at={r.deadline_at} dateOnly={r.deadline_is_date_only} tz={r.deadline_timezone} now={iso} />
                      </div>
                    </div>
                    <ScoreBar value={Number(r.total_score)} className="hidden w-28 sm:flex" />
                    <span className="tabular text-sm font-bold sm:hidden">{Math.round(Number(r.total_score))}</span>
                  </li>
                ))}
              </ul>
            ) : <EmptyState title="No scored opportunities yet" description="Matches appear once tenders are collected and the company profile has services." />}
          </CardBody>
        </Card>

        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="bg-gradient-to-r from-orange-500 to-amber-500 px-4 py-2 text-xs font-bold uppercase tracking-wide text-white">Pakistan priority</div>
            <CardBody className="space-y-3">
              {d.pk.rows.length ? d.pk.rows.map((r, i) => (
                <Link key={r.id} href={`/tenders/${r.id}`} className="block rounded-lg border border-border p-3 hover:border-emerald-500/50">
                  <div className="flex items-center gap-2 text-[11px] font-bold text-orange-600">#{i + 1}{r.total_score != null ? <span className="text-muted">· match {Math.round(Number(r.total_score))}</span> : null}</div>
                  <div className="mt-1 line-clamp-2 text-sm font-medium">{r.title}</div>
                </Link>
              )) : <p className="text-sm text-muted">No active relevant Pakistan tenders right now.</p>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Routes to market" description="Open opportunities by recommended route" />
            <CardBody className="space-y-2">
              {d.routes.length ? d.routes.map((r) => {
                const max = Math.max(...d.routes.map((x) => x.n));
                return (
                  <div key={r.best_route} className="flex items-center gap-2 text-sm">
                    <span className="w-24 shrink-0">{ROUTE_LABEL[r.best_route] ?? humanize(r.best_route)}</span>
                    <span className="h-2 rounded-full bg-emerald-500" style={{ width: `${Math.max(4, (r.n / max) * 100)}%` }} />
                    <span className="tabular text-xs text-muted">{r.n}</span>
                  </div>
                );
              }) : <p className="text-sm text-muted">No routes yet.</p>}
            </CardBody>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader title="Closing soon" description="Relevant tenders with a deadline in the next 14 days" />
          <CardBody className="p-0">
            {d.closing.length ? <ul className="divide-y divide-border">{d.closing.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <Flag code={r.country_code} name={r.country_name} />
                <Link href={`/tenders/${r.id}`} className="min-w-0 flex-1 truncate hover:underline">{r.title}</Link>
                <Deadline at={r.deadline_at} dateOnly={r.deadline_is_date_only} tz={r.deadline_timezone} now={iso} />
              </li>
            ))}</ul> : <p className="p-4 text-sm text-muted">Nothing relevant closes in the next 14 days.</p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Bid pipeline activity" action={<Link className="text-xs font-semibold text-emerald-700 dark:text-emerald-300" href="/opportunities/applications">Pipeline →</Link>} />
          <CardBody className="p-0">
            {d.moves.length ? <ul className="divide-y divide-border">{d.moves.map((m, i) => (
              <li key={i} className="px-4 py-2.5 text-sm">
                <Link href={`/tenders/${m.id}`} className="hover:underline">{truncate(m.title, 80)}</Link>
                <div className="text-xs text-muted">{m.who ?? "Someone"} moved it to <strong>{stageLabel(m.to_status)}</strong> · {relativeTime(m.created_at, now)}</div>
              </li>
            ))}</ul> : <p className="p-4 text-sm text-muted">No tenders in the pipeline yet. Use “Add to pipeline” on any tender.</p>}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
