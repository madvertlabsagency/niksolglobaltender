import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Deadline, DemoBadge, Flag, NewBadge, ScoreBar, TenderStatusBadge } from "@/components/data/display";
import { formatDate, formatMoney, humanize, truncate } from "@/lib/utils";
import type { TenderRow } from "./tender-table";
import { RowShareActions } from "@/components/opportunity/share";
import { stageLabel } from "@/lib/applications";

export function TenderCards({ rows }: { rows: TenderRow[] }) {
  return (
    <div className="grid gap-3 p-3 md:grid-cols-2 2xl:grid-cols-3">
      {rows.map((r) => (
        <article key={r.id} className="flex flex-col rounded-card border border-border bg-surface p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <Flag code={r.country_code} name={r.country_name} showName className="text-xs font-semibold" />
            <TenderStatusBadge status={r.status} />
          </div>
          <Link href={`/tenders/${r.id}`} className="font-semibold leading-snug hover:text-accent">{truncate(r.title, 140)}</Link>
          <p className="mt-1 text-xs text-muted">{r.buyer_name ?? r.funder_name ?? r.source_name}</p>
          <div className="mt-2 flex flex-wrap gap-1"><NewBadge firstSeen={r.first_seen_at} /><DemoBadge isDemo={r.is_demo} /><Badge>{humanize(r.notice_kind)}</Badge></div>
          <div className="mt-auto grid grid-cols-2 gap-2 border-t border-border pt-3 text-xs">
            <div><p className="text-muted">Deadline</p><Deadline at={r.deadline_at} dateOnly={r.deadline_is_date_only} /></div>
            <div><p className="text-muted">Value</p><p className="tabular">{formatMoney(r.estimated_value, r.currency)}</p></div>
            <div><p className="text-muted">Published</p><p className="tabular">{formatDate(r.published_at)}</p></div>
            <div><p className="text-muted">NIKSOL match</p><ScoreBar value={r.total_score} /></div>
          </div>
        </article>
      ))}
    </div>
  );
}

export function TenderList({ rows }: { rows: TenderRow[] }) {
  return (
    <ul className="divide-y divide-border">
      {rows.map((r) => (
        <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-surface-2/60">
          <Flag code={r.country_code} name={r.country_name} />
          <Link href={`/tenders/${r.id}`} className="min-w-0 flex-1 truncate font-medium hover:text-accent">{r.title}</Link>
          <TenderStatusBadge status={r.status} />
          <span className="hidden w-48 text-xs md:block"><Deadline at={r.deadline_at} dateOnly={r.deadline_is_date_only} /></span>
          <ScoreBar value={r.total_score} className="hidden lg:flex" />
        </li>
      ))}
    </ul>
  );
}

/** Phone layout for the table view: one tappable card per tender, with its quick actions. */
export function TenderMobileList({ rows, now, whatsapp, services = {} }: {
  rows: TenderRow[]; now: string; whatsapp: { number: string; message: string }; services?: Record<string, { name: string; verified: boolean }>;
}) {
  return (
    <ul className="divide-y divide-border">
      {rows.map((r) => {
        const matched = (r.industries ?? []).filter((i) => services[i]);
        return (
          <li key={r.id} className="px-3 py-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <Flag code={r.country_code} name={r.country_name} showName className="font-semibold" />
              <TenderStatusBadge status={r.status} />
            </div>
            <Link href={`/tenders/${r.id}`} className="mt-1.5 block text-[15px] font-semibold leading-snug active:text-accent">{truncate(r.title, 160)}</Link>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <NewBadge firstSeen={r.first_seen_at} now={now} />
              {r.app_status ? <Badge tone="navy">{stageLabel(r.app_status)}</Badge> : null}
              <Deadline at={r.deadline_at} dateOnly={r.deadline_is_date_only} tz={r.deadline_timezone} now={now} />
            </div>
            {matched.length ? (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {matched.slice(0, 3).map((i) => <span key={i} className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">✓ {services[i].name}</span>)}
              </div>
            ) : null}
            <div className="mt-2 flex items-center justify-between gap-2">
              {r.total_score != null ? <ScoreBar value={r.total_score} className="w-32" /> : <span className="text-xs text-muted">Not scored</span>}
              <RowShareActions id={r.id} title={r.title} country={r.country_name} deadline={r.deadline_at} sourceUrl={r.source_url} score={r.total_score} whatsapp={whatsapp} comments={r.comments} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
