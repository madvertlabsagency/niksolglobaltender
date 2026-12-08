import "server-only";
import type { Tx } from "../db";

/**
 * Rule-based natural-language query understanding: pulls countries, funders,
 * time windows and status words out of a sentence and leaves the rest as
 * ranked keywords. It is NOT semantic search; that requires an embedding provider.
 */
export type NlResult = { countries: string[]; funders: string[]; deadlineWithinDays: number | null; statuses: string[]; keywords: string[]; understood: string[] };

let cache: { at: number; countries: [string, string][]; funders: [string, string][] } | null = null;

async function lexicon(tx: Tx) {
  if (cache && Date.now() - cache.at < 3600_000) return cache;
  const countries = (await tx`
    select lower(name) as k, code from public.countries union select lower(alias), country_code from public.country_aliases`).map((r) => [r.k as string, (r.code as string).trim()] as [string, string]);
  const funders = (await tx`select lower(name) as k, code from public.funding_organizations union select lower(code), code from public.funding_organizations`).map((r) => [r.k as string, r.code as string] as [string, string]);
  countries.sort((a, b) => b[0].length - a[0].length);
  funders.sort((a, b) => b[0].length - a[0].length);
  cache = { at: Date.now(), countries, funders };
  return cache;
}

const STOP = new Set("a an the in on of for to and or with from by at is are be show me find list all any tenders tender opportunities opportunity notices notice projects project contracts contract which that this next within days weeks week month months".split(" "));

export async function parseNatural(tx: Tx, input: string): Promise<NlResult> {
  let text = ` ${input.toLowerCase().normalize("NFKC").slice(0, 300)} `;
  const out: NlResult = { countries: [], funders: [], deadlineWithinDays: null, statuses: [], keywords: [], understood: [] };
  const lx = await lexicon(tx);
  for (const [k, code] of lx.countries) {
    if (k.length < 4 && k !== "uae" && k !== "drc") continue; // avoid matching short tokens like "in"
    const re = new RegExp(`[\\s,.(]${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s,.)']`);
    if (re.test(text)) { if (!out.countries.includes(code)) out.countries.push(code); text = text.replace(re, " "); out.understood.push(`country: ${k}`); }
  }
  for (const [k, code] of lx.funders) {
    const re = new RegExp(`[\\s,.(]${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s,.)']`);
    if (re.test(text)) { if (!out.funders.includes(code)) out.funders.push(code); text = text.replace(re, " "); out.understood.push(`funder: ${k}`); }
  }
  const win = text.match(/(?:closing|due|deadline)\s+(?:in|within)\s+(\d{1,3})\s+(day|week|month)s?/) ?? text.match(/\bnext\s+(\d{1,3})\s+(day|week|month)s?/);
  if (win) {
    out.deadlineWithinDays = Number(win[1]) * (win[2] === "week" ? 7 : win[2] === "month" ? 30 : 1);
    text = text.replace(win[0], " ");
  } else if (/\b(closing soon|closing this week|this week)\b/.test(text)) { out.deadlineWithinDays = 7; text = text.replace(/\b(closing soon|closing this week|this week)\b/, " "); }
  else if (/\b(this month|closing this month)\b/.test(text)) { out.deadlineWithinDays = 30; text = text.replace(/\b(closing this month|this month)\b/, " "); }
  if (out.deadlineWithinDays) out.understood.push(`deadline within ${out.deadlineWithinDays} days`);
  if (/\b(open|active|live)\b/.test(text)) { out.statuses.push("open", "closing_soon", "published", "amended"); text = text.replace(/\b(open|active|live)\b/g, " "); out.understood.push("status: open"); }
  out.keywords = [...new Set(text.split(/[^\p{L}\p{N}\-]+/u).filter((w) => w.length > 1 && !STOP.has(w)))].slice(0, 12);
  return out;
}
