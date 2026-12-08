import Link from "next/link";
import { Download, LayoutGrid, List, Map as MapIcon, Table2 } from "lucide-react";
import { requireContext } from "@/lib/auth/session";
import { withUser } from "@/lib/db";
import { can } from "@/lib/rbac";
import { filterOptions } from "@/lib/queries/options";
import { getSetting, WHATSAPP_DEFAULT } from "@/lib/settings";
import { searchTenders, SORTS, EFFECTIVE_STATUS, type TenderFilters } from "@/lib/queries/tenders";
import { describe } from "@/lib/search/boolean";
import { cn, formatDate, formatNumber, withParams } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, Notice } from "@/components/ui/states";
import { Pagination } from "@/components/data/pagination";
import { SaveSearchButton } from "@/components/data/save-search";
import { WorldMap } from "@/components/data/world-map";
import { FiltersPanel } from "./filters-panel";
import { TenderFiltersForm } from "./filters";
import { TenderTable, type TenderRow } from "./tender-table";
import { TenderMobileList, TenderCards, TenderList } from "./tender-cards";

const VIEWS = [
  { key: "table", label: "Table", icon: Table2 },
  { key: "list", label: "Compact", icon: List },
  { key: "cards", label: "Cards", icon: LayoutGrid },
  { key: "map", label: "Map", icon: MapIcon },
];

export async function TenderExplorer({ params, basePath, title, description, eyebrow, forced = {}, emptyHint }: {
  params: Record<string, string>; basePath: string; title: string; description?: React.ReactNode; eyebrow?: string; forced?: Partial<TenderFilters>; emptyHint?: React.ReactNode;
}) {
  const ctx = await requireContext();
  const orgId = ctx.org.organization_id;
  const f: TenderFilters = { ...params, ...forced };
  const view = VIEWS.some((v) => v.key === f.view) ? f.view! : "table";
  const data = await withUser(ctx.user.id, async (tx) => {
    const [res, options, coverage, mapCounts, whatsapp, services] = await Promise.all([
      searchTenders(tx, orgId, f),
      filterOptions(tx),
      tx`select count(distinct t.source_id)::int as sources, min(t.published_at) as earliest, max(t.first_seen_at) as latest, count(*)::int as n from public.tenders t where t.duplicate_of is null`,
      view === "map" ? searchTenders(tx, orgId, { ...f, page: "1" }, { limit: 5000 }).then((r) => r.rows) : Promise.resolve([]),
      getSetting(tx, orgId, "sharing.whatsapp", WHATSAPP_DEFAULT),
      tx`select cc.capability_code, i.name, bool_or(cc.status = 'confirmed') as verified from public.company_capabilities cc join public.industries i on i.code = cc.capability_code
         where cc.organization_id = ${orgId} and cc.status in ('confirmed', 'claimed_unverified') group by 1, 2`,
    ]);
    return { res, options, coverage: coverage[0], mapCounts, whatsapp, services: Object.fromEntries(services.map((s) => [s.capability_code, { name: s.name as string, verified: s.verified as boolean }])) };
  });
  const { res, options, coverage } = data;
  const rows = res.rows as unknown as TenderRow[];
  const exportHref = withParams("/api/export/tenders", { ...params, ...(forced as Record<string, string>) }, { page: null, view: null });
  const counts: Record<string, number> = {};
  for (const r of data.mapCounts) if (r.country_code) counts[(r.country_code as string).trim()] = (counts[(r.country_code as string).trim()] ?? 0) + 1;
  const nowIso = new Date().toISOString();
  const queryDesc = res.parsed ? describe(res.parsed) : null;

  return (
    <div>
      <PageHeader
        eyebrow={eyebrow}
        title={title}
        description={description}
        actions={
          <>
            <SaveSearchButton scope="tenders" query={{ ...params, ...(forced as Record<string, string>) }} />
            <Button asChild size="sm" variant="secondary"><a href={exportHref}><Download /> Export CSV</a></Button>
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[260px_1fr]">
        <FiltersPanel active={Object.keys(params).filter((k) => !["sort", "page", "view"].includes(k)).length}>
          <TenderFiltersForm f={f} options={options} basePath={basePath} />
        </FiltersPanel>
        <div className="min-w-0 space-y-3">
          {Object.keys(data.services).length === 0 ? (
            <Notice tone="warning">No services are selected in the <Link className="font-semibold underline" href="/tools/company-profile">company capability profile</Link> yet. Pick NIKSOL&apos;s services there to get service-matched opportunities like a lead marketplace.</Notice>
          ) : null}
          {res.nl ? (
            <Notice tone="info">
              Natural-language search is rule-based. Understood: {res.nl.understood.length ? res.nl.understood.join("; ") : "no structured filters"}
              {res.nl.keywords.length ? <>; ranked by keywords: {res.nl.keywords.join(", ")}</> : null}. Semantic (meaning-based) search needs an embedding provider, which is not configured.
            </Notice>
          ) : queryDesc ? <p className="text-xs text-muted">Query interpreted as <code className="rounded bg-surface-2 px-1">{queryDesc}</code></p> : null}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
              <p className="text-sm"><span className="tabular font-bold">{formatNumber(res.total)}</span> <span className="text-muted">matching records</span></p>
              <div className="flex items-center gap-2">
                <form action={basePath} className="flex items-center gap-1">
                  {Object.entries(params).filter(([k]) => k !== "sort" && k !== "page").map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
                  <label htmlFor="sort" className="text-xs text-muted">Sort</label>
                  <select id="sort" name="sort" defaultValue={res.sort} className="h-8 rounded-md border border-border bg-surface px-2 text-xs">
                    {Object.keys(SORTS).map((s) => <option key={s} value={s}>{{ relevance: "Search relevance", newest: "Newest published", deadline: "Closing soonest", value: "Highest value", score: "Best NIKSOL match", first_seen: "Recently collected" }[s]}</option>)}
                  </select>
                  <Button size="sm" variant="ghost" type="submit">Go</Button>
                </form>
                <div className="flex rounded-md border border-border p-0.5" role="group" aria-label="View">
                  {VIEWS.map((v) => (
                    <Link key={v.key} href={withParams(basePath, params, { view: v.key === "table" ? null : v.key, page: null })} aria-label={`${v.label} view`} aria-pressed={view === v.key}
                      className={cn("rounded p-1.5", view === v.key ? "bg-surface-2 text-accent" : "text-muted hover:text-fg")}>
                      <v.icon className="size-4" />
                    </Link>
                  ))}
                </div>
              </div>
            </div>
            {rows.length === 0 ? (
              <EmptyState title="No tenders match these filters" description={emptyHint ?? "Widen the date range, clear filters, or include records below the relevance threshold."} />
            ) : view === "map" ? (
              <div className="p-4"><WorldMap counts={counts} label="Matching tenders by country" hrefFor={(c) => withParams(basePath, params, { country: c, view: null, page: null })} /></div>
            ) : view === "cards" ? <TenderCards rows={rows} /> : view === "list" ? <TenderList rows={rows} /> : (
              <>
                <div className="md:hidden"><TenderMobileList rows={rows} now={nowIso} whatsapp={data.whatsapp} services={data.services} /></div>
                <div className="hidden md:block"><TenderTable rows={rows} canWrite={can(ctx.role, "write", ctx.user.is_platform_admin)} exportHref={exportHref} now={nowIso} whatsapp={data.whatsapp} services={data.services} /></div>
              </>
            )}
            {view !== "map" && rows.length ? <Pagination page={res.page} pageSize={res.pageSize} total={res.total} params={params} basePath={basePath} /> : null}
          </Card>
          <p className="text-[11px] text-muted">
            Coverage: {formatNumber(coverage.n)} notices from {coverage.sources} official sources, published {formatDate(coverage.earliest)} onwards, last collected {formatDate(coverage.latest, { time: true })}.
            This is collected data, not the full size of any national market. Values are shown in original currency; USD filters use documented ECB/peg rates only.
          </p>
        </div>
      </div>
    </div>
  );
}
export { EFFECTIVE_STATUS };
