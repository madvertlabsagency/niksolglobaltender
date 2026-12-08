import Link from "next/link";
import { requireContext } from "@/lib/auth/session";
import { withUser } from "@/lib/db";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Notice } from "@/components/ui/states";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { Flag, ScoreBar } from "@/components/data/display";
import { formatDate, formatMoney, formatNumber, formatUsd, humanize, truncate } from "@/lib/utils";

export type Col = {
  h: string;
  f: string;
  kind?: "text" | "date" | "datetime" | "money" | "usd" | "num" | "flag" | "badge" | "score" | "link" | "ext" | "mono";
  href?: string; // for link: path with {field} placeholders
  cur?: string; // for money: currency field
  sub?: string; // optional secondary line field
  className?: string;
};

function fill(tpl: string, r: Record<string, unknown>) {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => encodeURIComponent(String(r[k] ?? "")));
}

function cell(c: Col, r: Record<string, any>) {
  const v = r[c.f];
  switch (c.kind) {
    case "date": return v ? formatDate(v) : <span className="text-muted">—</span>;
    case "datetime": return v ? formatDate(v, { time: true }) : <span className="text-muted">—</span>;
    case "money": return v == null ? <span className="text-muted">Not disclosed</span> : formatMoney(Number(v), r[c.cur ?? "currency"]);
    case "usd": return v == null ? <span className="text-muted">—</span> : formatUsd(Number(v));
    case "num": return <span className="tabular">{formatNumber(v == null ? null : Number(v))}</span>;
    case "flag": return v ? <Flag code={String(v).trim()} name={r.country_name ?? null} showName /> : <span className="text-muted">—</span>;
    case "badge": return v ? <Badge>{humanize(String(v))}</Badge> : null;
    case "score": return <ScoreBar value={v == null ? null : Number(v)} className="w-28" />;
    case "mono": return <span className="font-mono text-xs">{v ?? "—"}</span>;
    case "ext": return v ? <a href={String(v)} target="_blank" rel="noopener noreferrer" className="text-accent underline">Source</a> : <span className="text-muted">—</span>;
    case "link": return <Link href={fill(c.href!, r)} className="font-medium hover:text-accent hover:underline">{truncate(String(v ?? "—"), 140)}</Link>;
    default: return v == null || v === "" ? <span className="text-muted">—</span> : truncate(String(v), 160);
  }
}

/**
 * Server-rendered list page. `sql` may reference $1 (organization id) and $2
 * (search text, or null). Results are capped; every value comes from the database.
 */
export async function DataPage({ eyebrow, title, description, sql, cols, empty, searchParams, searchable, notice, actions, limit = 100 }: {
  eyebrow: string; title: string; description?: React.ReactNode; sql: string; cols: Col[];
  empty: { title: string; description?: React.ReactNode; action?: React.ReactNode };
  searchParams?: Promise<Record<string, string | string[] | undefined>>; searchable?: string; notice?: React.ReactNode; actions?: React.ReactNode; limit?: number;
}) {
  const ctx = await requireContext();
  const sp = searchParams ? await searchParams : {};
  const qv = typeof sp.q === "string" && sp.q.trim() ? sp.q.trim().slice(0, 100) : null;
  const params: unknown[] = [];
  if (sql.includes("$1")) params.push(ctx.org.organization_id);
  if (sql.includes("$2")) params.push(qv);
  const rows = await withUser(ctx.user.id, (tx) => tx.unsafe(`${sql} limit ${limit}`, params as never[])) as Record<string, any>[];
  return (
    <div className="space-y-4">
      <PageHeader eyebrow={eyebrow} title={title} description={description} actions={actions} />
      {notice}
      {searchable ? (
        <form className="flex max-w-md gap-2">
          <input name="q" defaultValue={qv ?? ""} placeholder={searchable} className="h-9 flex-1 rounded-md border border-border bg-surface px-3 text-sm" />
          <button className="h-9 rounded-md bg-gradient-to-b from-emerald-500 to-emerald-700 px-4 text-sm font-semibold text-white">Search</button>
        </form>
      ) : null}
      <Card className="overflow-hidden">
        {rows.length === 0 ? <EmptyState {...empty} /> : (
          <div className="overflow-x-auto">
            <Table>
              <THead><tr>{cols.map((c) => <Th key={c.h} className={c.className}>{c.h}</Th>)}</tr></THead>
              <tbody>
                {rows.map((r, i) => (
                  <Tr key={String(r.id ?? r.code ?? i)}>
                    {cols.map((c) => (
                      <Td key={c.h} className={c.className}>
                        {cell(c, r)}
                        {c.sub && r[c.sub] ? <div className="mt-0.5 text-xs text-muted">{truncate(String(r[c.sub]), 120)}</div> : null}
                      </Td>
                    ))}
                  </Tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </Card>
      {rows.length >= limit ? <p className="text-xs text-muted">Showing the first {limit}. Use search to narrow down.</p> : null}
    </div>
  );
}

/** For features that need a service which is not configured. States what is missing; invents nothing. */
export function Unavailable({ eyebrow, title, description, reason, alternatives }: {
  eyebrow: string; title: string; description: string; reason: string; alternatives: { label: string; href: string; text: string }[];
}) {
  return (
    <div className="space-y-4">
      <PageHeader eyebrow={eyebrow} title={title} description={description} />
      <Notice tone="warning">{reason}</Notice>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {alternatives.map((a) => (
          <Link key={a.href} href={a.href} className="rounded-card border border-border bg-surface p-4 transition hover:border-emerald-500/50 hover:shadow-md">
            <p className="font-semibold">{a.label} →</p>
            <p className="mt-1 text-sm text-muted">{a.text}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
