"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Bookmark, Download, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { Flag, TenderStatusBadge, Deadline, ScoreBar, DemoBadge, NewBadge } from "@/components/data/display";
import { bulkSaveTenders, addToWatchlist } from "@/lib/actions/opportunity";
import { formatDate, formatMoney, humanize, truncate } from "@/lib/utils";
import { RowShareActions } from "@/components/opportunity/share";
import { stageLabel } from "@/lib/applications";

export type TenderRow = {
  id: string; title: string; reference_number: string | null; country_code: string | null; country_name: string | null; notice_kind: string; status: string;
  published_at: string | null; deadline_at: string | null; deadline_is_date_only: boolean | null; deadline_timezone: string | null; estimated_value: number | null;
  currency: string | null; value_usd: number | null; relevance_score: number | null; industries: string[] | null; first_seen_at: string; is_demo: boolean; source_name: string; funder_name: string | null;
  buyer_name: string | null; total_score: number | null; best_route: string | null; eligibility_status: string | null; user_status: string | null; disqualified: boolean | null;
  app_status: string | null; comments: number; source_url: string | null;
};

export function TenderTable({ rows, canWrite, exportHref, compact = false, now, whatsapp, services = {} }: { rows: TenderRow[]; canWrite: boolean; exportHref: string; compact?: boolean; now: string; whatsapp: { number: string; message: string }; services?: Record<string, { name: string; verified: boolean }> }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const all = rows.length > 0 && selected.size === rows.length;
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const ids = [...selected];
  return (
    <div>
      {selected.size > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-emerald-500/5 px-3 py-2 text-xs" role="toolbar" aria-label="Bulk actions">
          <span className="font-semibold">{selected.size} selected</span>
          {canWrite ? (
            <>
              <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => { const r = await bulkSaveTenders(ids); r.ok ? toast.success(r.message) : toast.error(r.error); })}>
                <Bookmark /> Save
              </Button>
              <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => { const r = await addToWatchlist("tender", ids); r.ok ? toast.success(r.message) : toast.error(r.error); })}>
                <Eye /> Add to watchlist
              </Button>
            </>
          ) : null}
          <Button size="sm" variant="secondary" asChild><a href={`${exportHref}${exportHref.includes("?") ? "&" : "?"}ids=${ids.join(",")}`}><Download /> Export selected</a></Button>
          <button className="ml-auto text-muted hover:text-fg" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      ) : null}
      <Table>
        <THead>
          <tr>
            <Th className="w-8"><input type="checkbox" aria-label="Select all on this page" checked={all} onChange={() => setSelected(all ? new Set() : new Set(rows.map((r) => r.id)))} /></Th>
            <Th>Opportunity</Th>
            <Th>Country</Th>
            {!compact ? <Th>Buyer / funder</Th> : null}
            <Th>Status</Th>
            <Th>Deadline</Th>
            <Th className="text-right">Est. value</Th>
            <Th>Match</Th>
            <Th><span className="sr-only">Actions</span></Th>
          </tr>
        </THead>
        <tbody>
          {rows.map((r) => (
            <Tr key={r.id} className={selected.has(r.id) ? "bg-emerald-500/5" : undefined}>
              <Td><input type="checkbox" aria-label={`Select ${r.title}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} /></Td>
              <Td className="min-w-[280px] max-w-[520px]">
                <Link href={`/tenders/${r.id}`} className="font-semibold leading-snug hover:text-accent hover:underline">{truncate(r.title, 160)}</Link>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                  <NewBadge firstSeen={r.first_seen_at} now={now} />
                  <DemoBadge isDemo={r.is_demo} />
                  {r.app_status ? <Badge tone="navy">{stageLabel(r.app_status)}</Badge> : r.user_status && r.user_status !== "new" ? <Badge tone="info">{humanize(r.user_status)}</Badge> : null}
                  <span>{humanize(r.notice_kind)}</span>
                  {r.reference_number ? <span className="font-mono">· {truncate(r.reference_number, 40)}</span> : null}
                  <span>· Published {formatDate(r.published_at)} · {r.source_name}</span>
                </div>
                {(r.industries ?? []).some((i) => services[i]) ? (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(r.industries ?? []).filter((i) => services[i]).slice(0, 4).map((i) => (
                      <span key={i} className={services[i].verified ? "rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white" : "rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"}>
                        ✓ {services[i].name}
                      </span>
                    ))}
                  </div>
                ) : null}
              </Td>
              <Td className="text-xs"><Flag code={r.country_code} name={r.country_name} showName /></Td>
              {!compact ? <Td className="max-w-[220px] text-xs"><div className="truncate">{r.buyer_name ?? <span className="text-muted">Buyer not stated</span>}</div><div className="truncate text-muted">{r.funder_name ?? ""}</div></Td> : null}
              <Td><TenderStatusBadge status={r.status} /></Td>
              <Td className="text-xs"><Deadline at={r.deadline_at} dateOnly={r.deadline_is_date_only} tz={r.deadline_timezone} now={now} /></Td>
              <Td className="tabular whitespace-nowrap text-right text-xs">{r.estimated_value !== null ? formatMoney(r.estimated_value, r.currency) : <span className="text-muted">Not disclosed</span>}</Td>
              <Td>
                {r.disqualified ? <Badge tone="danger">Excluded</Badge> : <ScoreBar value={r.total_score} label="NIKSOL match" />}
                {r.best_route && r.best_route !== "none" && !r.disqualified ? <div className="mt-0.5 text-[10px] text-muted">{humanize(r.best_route)}</div> : null}
              </Td>
              <Td><RowShareActions id={r.id} title={r.title} country={r.country_name} deadline={r.deadline_at} sourceUrl={r.source_url} score={r.total_score} whatsapp={whatsapp} comments={r.comments} /></Td>
            </Tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
