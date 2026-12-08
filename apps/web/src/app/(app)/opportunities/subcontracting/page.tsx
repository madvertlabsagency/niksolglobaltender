import { requireContext } from "@/lib/auth/session";
import { withUser } from "@/lib/db";
import { PageHeader, Stat } from "@/components/ui/page-header";
import { EmptyState, Notice } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { Pagination } from "@/components/data/pagination";
import { Flag, ScoreBar, Unknown } from "@/components/data/display";
import { PLAYBOOKS } from "@/lib/matching/advice";
import { formatDate, formatMoney, pickParams } from "@/lib/utils";

export const metadata = { title: "Subcontracting opportunities" };
const PAGE = 25;

type Component = { key: string; label: string; basis: string; niksol_capability: string };

export default async function SubcontractingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = pickParams(await searchParams);
  const page = Math.max(1, Number(params.page) || 1);
  const ctx = await requireContext();
  const orgId = ctx.org.organization_id;
  const { rows, stats } = await withUser(ctx.user.id, async (tx) => {
    const rows = await tx`
      select so.id, so.fit_score, so.components, so.timing_assessment, so.recommended_approach, so.evidence_level, so.status,
        a.id as award_id, a.title, a.country_code, c.name as country_name, a.award_date, a.amount, a.currency, ct.name as contractor, count(*) over() as total
      from public.subcontracting_opportunities so
      join public.contract_awards a on a.id = so.award_id
      join public.contractors ct on ct.id = so.contractor_id
      left join public.countries c on c.code = a.country_code
      where so.organization_id = ${orgId} and so.status <> 'dismissed'
      order by so.fit_score desc nulls last, a.award_date desc nulls last
      limit ${PAGE} offset ${(page - 1) * PAGE}`;
    const [stats] = await tx`
      select count(*)::int as leads, count(distinct contractor_id)::int as contractors,
        count(*) filter (where components::text like '%"niksol_capability": "confirmed"%')::int as confirmed
      from public.subcontracting_opportunities where organization_id = ${orgId} and status <> 'dismissed'`;
    return { rows, stats };
  });
  const total = Number(rows[0]?.total ?? 0);
  return (
    <div>
      <PageHeader eyebrow="Opportunity Engine" title="Subcontracting opportunities"
        description="Contracts already awarded to other firms where NIKSOL could join as a subcontractor or supplier. Each lead names the parts of the work it could cover and why." />
      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="Leads" value={stats.leads} />
        <Stat label="Prime contractors" value={stats.contractors} />
        <Stat label="Match confirmed services" value={stats.confirmed} hint="Confirmed in the company profile" />
      </div>
      <details className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4" open={page === 1}>
        <summary className="cursor-pointer text-sm font-bold">How NIKSOL can win subcontracts</summary>
        <p className="mt-2 text-xs text-muted">Abroad, subcontracting needs no JV partner. At home it is a way into contracts too large to bid alone.</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">{PLAYBOOKS.subcontract.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      </details>
      <Notice tone="info" className="mb-4">These are inferred from award records using rules, not confirmed subcontracting needs. Check with the prime contractor before quoting.</Notice>
      {rows.length === 0 ? (
        <EmptyState title="No subcontracting leads yet" description="Leads appear after relevant contract awards are ingested and matched." />
      ) : (
        <Table>
          <THead><tr><Th>Award</Th><Th>Prime contractor</Th><Th>Work NIKSOL could cover</Th><Th className="w-32">Fit</Th></tr></THead>
          <tbody>
            {rows.map((r) => (
              <Tr key={r.id}>
                <Td>
                  <div className="font-medium">{r.title}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <Flag code={r.country_code} name={r.country_name} showName />
                    <span>· Awarded {r.award_date ? formatDate(r.award_date) : "date unknown"}</span>
                    <span>· {r.amount ? formatMoney(Number(r.amount), r.currency) : <Unknown>Value unknown</Unknown>}</span>
                  </div>
                  {r.timing_assessment ? <div className="mt-1 text-xs text-slate-500">{r.timing_assessment}</div> : null}
                </Td>
                <Td className="text-sm">{r.contractor}</Td>
                <Td>
                  <div className="flex flex-wrap gap-1">
                    {(r.components as Component[]).map((c) => (
                      <Badge key={c.key} tone={c.niksol_capability === "confirmed" ? "accent" : "neutral"} title={c.basis}>{c.label}</Badge>
                    ))}
                  </div>
                  {r.recommended_approach ? <div className="mt-1 text-xs text-slate-500">{r.recommended_approach}</div> : null}
                </Td>
                <Td><ScoreBar value={r.fit_score == null ? null : Number(r.fit_score)} /></Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={PAGE} total={total} params={params} basePath="/opportunities/subcontracting" />
    </div>
  );
}
