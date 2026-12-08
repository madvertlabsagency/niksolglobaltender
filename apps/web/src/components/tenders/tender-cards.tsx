import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Deadline, DemoBadge, Flag, NewBadge, ScoreBar, TenderStatusBadge } from "@/components/data/display";
import { formatDate, formatMoney, humanize, truncate } from "@/lib/utils";
import type { TenderRow } from "./tender-table";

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
