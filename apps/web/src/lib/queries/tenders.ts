import "server-only";
import type { Tx } from "../db";
import { parseBoolean, type Node } from "../search/boolean";
import { parseNatural, type NlResult } from "../search/natural";
import { isUuid } from "../utils";

export const EFFECTIVE_STATUS = (alias = "t") =>
  `public.effective_tender_status(${alias}.lifecycle_status, ${alias}.deadline_at, ${alias}.notice_kind, ${alias}.published_at, now())`;

export const TENDER_STATUSES = ["upcoming", "published", "open", "amended", "closing_soon", "closed", "award_pending", "awarded", "cancelled", "unknown"] as const;
export const ACTIVE_STATUSES = ["upcoming", "published", "open", "amended", "closing_soon"];

export type TenderFilters = {
  q?: string; mode?: "boolean" | "nl"; country?: string; region?: string; industry?: string; category?: string; funder?: string; buyer?: string;
  kind?: string; status?: string; min_usd?: string; max_usd?: string; currency?: string; pub_from?: string; pub_to?: string; dl_from?: string; dl_to?: string;
  method?: string; scope?: string; eligibility?: string; min_score?: string; source?: string; language?: string; relevant?: string; sort?: string;
  page?: string; view?: string; route?: string; ids?: string; app?: string; mine?: string;
};

export const SORTS: Record<string, string> = {
  relevance: "rank desc nulls last, t.relevance_score desc nulls last, t.published_at desc nulls last",
  newest: "t.published_at desc nulls last",
  deadline: "t.deadline_at asc nulls last",
  value: "value_usd desc nulls last",
  score: "m.total_score desc nulls last",
  first_seen: "t.first_seen_at desc",
};

function compile(tx: Tx, n: Node): ReturnType<Tx> {
  switch (n.type) {
    case "term":
      return n.prefix
        ? tx`(to_tsquery('simple', public.immutable_unaccent(${n.value + ":*"})) || to_tsquery('english', ${n.value + ":*"}))`
        : tx`(plainto_tsquery('simple', public.immutable_unaccent(${n.value})) || plainto_tsquery('english', ${n.value}))`;
    case "phrase":
      return tx`(phraseto_tsquery('simple', public.immutable_unaccent(${n.value})) || phraseto_tsquery('english', ${n.value}))`;
    case "not":
      return tx`(!! ${compile(tx, n.node)})`;
    case "and":
      return tx`(${compile(tx, n.left)} && ${compile(tx, n.right)})`;
    case "or":
      return tx`(${compile(tx, n.left)} || ${compile(tx, n.right)})`;
  }
}

const csv = (v?: string) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 50) : []);
const num = (v?: string) => (v && /^\d+(\.\d+)?$/.test(v) ? Number(v) : null);
const date = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

export async function searchTenders(tx: Tx, orgId: string, f: TenderFilters, opts: { pageSize?: number; limit?: number } = {}) {
  const pageSize = opts.limit ?? opts.pageSize ?? 25;
  const page = Math.max(1, Math.min(400, Number(f.page) || 1));
  let nl: NlResult | null = null;
  let query: ReturnType<Tx> | null = null;
  let parsed: Node | null = null;
  if (f.q?.trim()) {
    if (f.mode === "nl") {
      nl = await parseNatural(tx, f.q);
      if (nl.keywords.length) {
        const ors = nl.keywords.map((k) => ({ type: "term", value: k, prefix: false }) as Node);
        parsed = ors.reduce((a, b) => ({ type: "or", left: a, right: b }));
      }
    } else parsed = parseBoolean(f.q);
    if (parsed) query = compile(tx, parsed);
  }
  const countries = [...csv(f.country).map((c) => c.toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)), ...(nl?.countries ?? [])];
  const funders = [...csv(f.funder), ...(nl?.funders ?? [])];
  const statuses = [...csv(f.status).filter((s) => (TENDER_STATUSES as readonly string[]).includes(s)), ...(nl?.statuses ?? [])];
  const industries = csv(f.industry);
  const kinds = csv(f.kind);
  const sources = csv(f.source);
  const minUsd = num(f.min_usd);
  const maxUsd = num(f.max_usd);
  const minScore = num(f.min_score);
  const relevantOnly = f.relevant !== "all";
  const ids = csv(f.ids).filter(isUuid);
  const dlWithin = nl?.deadlineWithinDays ?? null;
  const routeCol = { direct: "direct_bid_score", subcontract: "subcontract_score", jv: "jv_score", supply: "supply_score" }[f.route ?? ""] ?? null;

  const where = tx`
    t.duplicate_of is null
    ${relevantOnly ? tx`and coalesce(t.relevance_score, 0) >= 15` : tx``}
    ${query ? tx`and t.search_vector @@ ${query}` : tx``}
    ${countries.length ? tx`and t.country_code = any(${countries}::bpchar[])` : tx``}
    ${f.region ? tx`and c.region_code = ${f.region}` : tx``}
    ${industries.length ? tx`and t.industries && ${industries}::text[]` : tx``}
    ${f.category ? tx`and t.procurement_category = ${f.category}` : tx``}
    ${funders.length ? tx`and fo.code = any(${funders}::text[])` : tx``}
    ${isUuid(f.buyer) ? tx`and t.procuring_entity_id = ${f.buyer}` : tx``}
    ${kinds.length ? tx`and t.notice_kind::text = any(${kinds}::text[])` : tx``}
    ${statuses.length ? tx`and ${tx.unsafe(EFFECTIVE_STATUS())}::text = any(${statuses}::text[])` : tx``}
    ${minUsd !== null ? tx`and public.convert_to_usd(t.estimated_value, t.currency, coalesce(t.published_at::date, current_date)) >= ${minUsd}` : tx``}
    ${maxUsd !== null ? tx`and public.convert_to_usd(t.estimated_value, t.currency, coalesce(t.published_at::date, current_date)) <= ${maxUsd}` : tx``}
    ${f.currency ? tx`and t.currency = ${f.currency.toUpperCase().slice(0, 3)}` : tx``}
    ${date(f.pub_from) ? tx`and t.published_at >= ${date(f.pub_from)}::date` : tx``}
    ${date(f.pub_to) ? tx`and t.published_at < ${date(f.pub_to)}::date + 1` : tx``}
    ${date(f.dl_from) ? tx`and t.deadline_at >= ${date(f.dl_from)}::date` : tx``}
    ${date(f.dl_to) ? tx`and t.deadline_at < ${date(f.dl_to)}::date + 1` : tx``}
    ${dlWithin ? tx`and t.deadline_at between now() and now() + ${dlWithin + " days"}::interval` : tx``}
    ${f.method ? tx`and t.procurement_method ilike ${"%" + f.method.replace(/[%_]/g, "") + "%"}` : tx``}
    ${f.scope ? tx`and t.bidding_scope = ${f.scope}` : tx``}
    ${f.eligibility ? tx`and m.eligibility_status = ${f.eligibility}` : tx``}
    ${minScore !== null ? tx`and m.total_score >= ${minScore}` : tx``}
    ${routeCol ? tx`and m.${tx(routeCol)} is not null and not m.disqualified` : tx``}
    ${sources.length ? tx`and s.key = any(${sources}::text[])` : tx``}
    ${f.language ? tx`and t.original_language = ${f.language}` : tx``}
    ${ids.length ? tx`and t.id = any(${ids}::uuid[])` : tx``}
    ${f.mine && ["saved", "pursuing", "reviewed", "dismissed"].includes(f.mine) ? tx`and m.user_status = ${f.mine}` : tx``}
    ${f.app ? (f.app === "any" ? tx`and ta.id is not null` : tx`and ta.status = ${f.app}`) : tx``}
  `;
  const sortKey = f.sort && SORTS[f.sort] ? f.sort : query ? "relevance" : routeCol ? "score" : "newest";
  const order = routeCol && sortKey === "score" ? `m.${routeCol} desc nulls last` : SORTS[sortKey];
  const from = tx`
    from public.tenders t
    join public.procurement_sources s on s.id = t.source_id
    left join public.countries c on c.code = t.country_code
    left join public.funding_organizations fo on fo.id = t.funding_organization_id
    left join public.procuring_entities pe on pe.id = t.procuring_entity_id
    left join public.opportunity_matches m on m.tender_id = t.id and m.organization_id = ${orgId}
    left join public.tender_applications ta on ta.tender_id = t.id and ta.organization_id = ${orgId}`;
  const rows = await tx`
    select t.id, t.title, t.reference_number, t.country_code, c.name as country_name, t.notice_kind::text as notice_kind,
      ${tx.unsafe(EFFECTIVE_STATUS())}::text as status, t.published_at, t.deadline_at, t.deadline_is_date_only, t.deadline_timezone,
      t.estimated_value, t.currency, public.convert_to_usd(t.estimated_value, t.currency, coalesce(t.published_at::date, current_date)) as value_usd,
      t.relevance_score, t.industries, t.first_seen_at, t.is_demo, t.source_url, s.name as source_name, s.key as source_key,
      fo.name as funder_name, fo.code as funder_code, pe.name as buyer_name, t.procurement_method, t.bidding_scope,
      m.total_score, m.best_route, m.eligibility_status, m.user_status, m.disqualified, ta.status as app_status,
      (select count(*)::int from public.notes n where n.organization_id = ${orgId} and n.related_type = 'tender' and n.related_id = t.id) as comments,
      ${query ? tx`ts_rank_cd(t.search_vector, ${query})` : tx`null::real`} as rank
    ${from} where ${where}
    order by ${tx.unsafe(order)}, t.id
    limit ${pageSize} offset ${(page - 1) * pageSize}`;
  const [{ total }] = opts.limit ? [{ total: rows.length }] : await tx`select count(*)::int as total ${from} where ${where}`;
  return { rows, total: total as number, page, pageSize, nl, parsed, sort: sortKey };
}
