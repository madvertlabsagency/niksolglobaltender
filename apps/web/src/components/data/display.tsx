import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { cn, countdown, formatDate, humanize, safeExternalUrl } from "@/lib/utils";

export function Flag({ code, name, className, showName = false }: { code?: string | null; name?: string | null; className?: string; showName?: boolean }) {
  const c = (code ?? "").trim().toLowerCase();
  if (!c) return <span className="text-muted">{showName ? "Country unknown" : "—"}</span>;
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)} title={name ?? code ?? undefined}>
      <span className={`fi fi-${c} rounded-[2px] shadow-[0_0_0_1px_rgba(0,0,0,0.08)]`} aria-hidden />
      {showName ? <span>{name ?? code}</span> : <span className="sr-only">{name ?? code}</span>}
    </span>
  );
}

const STATUS_TONE: Record<string, BadgeTone> = {
  open: "accent", published: "accent", closing_soon: "warning", amended: "info", upcoming: "info",
  closed: "neutral", award_pending: "neutral", awarded: "navy", cancelled: "danger", unknown: "neutral",
};
export function TenderStatusBadge({ status }: { status: string | null | undefined }) {
  const s = status ?? "unknown";
  return <Badge tone={STATUS_TONE[s] ?? "neutral"}>{humanize(s)}</Badge>;
}

export function Deadline({ at, dateOnly, tz, now }: { at: string | Date | null; dateOnly?: boolean | null; tz?: string | null; now?: string }) {
  const c = countdown(at, now ? new Date(now) : undefined);
  const tone = { ok: "text-emerald-700 dark:text-emerald-300", warning: "text-amber-700 dark:text-amber-300", danger: "text-orange-700 dark:text-orange-300 font-semibold", muted: "text-muted" }[c.tone];
  return (
    <span className="whitespace-nowrap">
      <span className="tabular">{formatDate(at)}</span>
      {at ? <span className={cn("ml-1.5 text-xs", tone)}>{c.label}</span> : null}
      {at && dateOnly ? <span className="ml-1 text-[10px] text-muted" title={`Source published a date only; treated as 23:59 ${tz ?? "local time"}`}>(date only)</span> : null}
    </span>
  );
}

export function ScoreBar({ value, label, className }: { value: number | null | undefined; label?: string; className?: string }) {
  if (value === null || value === undefined) return <span className="text-xs text-muted">Not scored</span>;
  const v = Math.max(0, Math.min(100, Math.round(value)));
  const color = v >= 70 ? "bg-accent" : v >= 45 ? "bg-amber-500" : "bg-slate-400";
  return (
    <div className={cn("flex items-center gap-2", className)} title={label ? `${label}: ${v}/100` : `${v}/100`}>
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-2 ring-1 ring-border">
        <div className={cn("h-full rounded-full", color)} style={{ width: `${v}%` }} />
      </div>
      <span className="tabular text-xs font-semibold">{v}</span>
    </div>
  );
}

export function ExternalSourceLink({ href, children = "Official source", className }: { href: string | null | undefined; children?: React.ReactNode; className?: string }) {
  const url = safeExternalUrl(href);
  if (!url) return <span className="text-xs text-muted">Source link unavailable</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow" className={cn("inline-flex items-center gap-1 text-accent hover:underline", className)}>
      {children}
      <ExternalLink className="size-3" />
    </a>
  );
}

export function DemoBadge({ isDemo }: { isDemo?: boolean | null }) {
  return isDemo ? <Badge tone="warning" title="Demonstration fixture — not live procurement data">DEMO</Badge> : null;
}

export function NewBadge({ firstSeen, hours = 48, now }: { firstSeen: string | Date | null | undefined; hours?: number; now?: string }) {
  if (!firstSeen) return null;
  const d = new Date(firstSeen);
  const ref = now ? new Date(now).getTime() : Date.now();
  return ref - d.getTime() < hours * 3600000 ? <Badge tone="accent">New</Badge> : null;
}

const VERIFY_TONE: Record<string, BadgeTone> = { officially_published: "accent", provider_verified: "info", unverified: "warning", outdated: "neutral", unknown: "neutral", confirmed: "accent", claimed_unverified: "warning", not_available: "neutral" };
export function VerificationBadge({ status }: { status: string | null | undefined }) {
  const s = status ?? "unknown";
  return <Badge tone={VERIFY_TONE[s] ?? "neutral"}>{humanize(s)}</Badge>;
}

export function EntityLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return <Link href={href} className={cn("font-semibold text-fg hover:text-accent hover:underline", className)}>{children}</Link>;
}

export function Unknown({ children = "Unknown" }: { children?: React.ReactNode }) {
  return <span className="italic text-muted">{children}</span>;
}
