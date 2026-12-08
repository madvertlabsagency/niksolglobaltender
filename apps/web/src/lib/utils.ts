import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const nfCompact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export function formatNumber(n: number | null | undefined, compact = false) {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return compact ? nfCompact.format(n) : nf0.format(n);
}

/** Money in its ORIGINAL currency. Never converts. */
export function formatMoney(amount: number | null | undefined, currency: string | null | undefined, compact = true) {
  if (amount === null || amount === undefined) return "Not disclosed";
  const cur = (currency ?? "").trim().toUpperCase();
  const num = compact ? nfCompact.format(amount) : nf0.format(amount);
  return cur ? `${cur} ${num}` : `${num} (currency unknown)`;
}

export function formatUsd(amount: number | null | undefined) {
  if (amount === null || amount === undefined) return "—";
  return "USD " + nfCompact.format(amount);
}

export function toDate(v: string | Date | null | undefined): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(v: string | Date | null | undefined, opts: { time?: boolean; tz?: string } = {}) {
  const d = toDate(v);
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
    ...(opts.time ? { hour: "2-digit", minute: "2-digit", timeZoneName: "short" } : {}),
    timeZone: opts.tz ?? "UTC",
  }).format(d);
}

export function relativeTime(v: string | Date | null | undefined, now = new Date()) {
  const d = toDate(v);
  if (!d) return "—";
  const diff = d.getTime() - now.getTime();
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [["day", 86400000], ["hour", 3600000], ["minute", 60000]];
  for (const [u, ms] of units) if (abs >= ms || u === "minute") return rtf.format(Math.round(diff / ms), u);
  return "now";
}

/** Deadline countdown: days/hours remaining, or null when passed/unknown. */
export function countdown(deadline: string | Date | null | undefined, now = new Date()) {
  const d = toDate(deadline);
  if (!d) return { label: "No deadline published", tone: "muted" as const, passed: false, days: null as number | null };
  const ms = d.getTime() - now.getTime();
  if (ms <= 0) return { label: "Deadline passed", tone: "muted" as const, passed: true, days: 0 };
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  const label = days > 0 ? `${days}d ${hours}h left` : `${hours}h left`;
  return { label, tone: days < 3 ? ("danger" as const) : days < 10 ? ("warning" as const) : ("ok" as const), passed: false, days };
}

export function titleCase(s: string | null | undefined) {
  if (!s) return "—";
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function humanize(s: string | null | undefined) {
  if (!s) return "—";
  const t = s.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function truncate(s: string | null | undefined, n: number) {
  if (!s) return "";
  return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s;
}

export function isUuid(s: unknown): s is string {
  return typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

export function safeExternalUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Build "path?query" from params, dropping empty values (and optionally overriding some). */
export function withParams(path: string, params: Record<string, string | undefined | null>, override: Record<string, string | undefined | null> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...override })) if (v !== undefined && v !== null && v !== "") q.set(k, v);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

export function pickParams(sp: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) {
    const val = Array.isArray(v) ? v[0] : v;
    if (typeof val === "string" && val.length && val.length < 600) out[k] = val;
  }
  return out;
}
