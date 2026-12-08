import "server-only";
import type { Tx } from "../db";
import { EFFECTIVE_STATUS } from "./tenders";

/**
 * Headline opportunities: active Pakistan tenders first (home market), ranked
 * by NIKSOL match, then energy relevance, then nearest deadline.
 */
export async function priorityHeadlines(tx: Tx, orgId: string, country = "PK", limit = 3) {
  const rows = await tx`
    select t.id, t.title, t.deadline_at, t.country_code, c.name as country_name, m.total_score, t.relevance_score, m.best_route,
      ${tx.unsafe(EFFECTIVE_STATUS())}::text as status
    from public.tenders t
    left join public.countries c on c.code = t.country_code
    left join public.opportunity_matches m on m.tender_id = t.id and m.organization_id = ${orgId}
    where t.duplicate_of is null and t.is_demo = false and t.country_code = ${country}
      and ${tx.unsafe(EFFECTIVE_STATUS())} in ('open', 'closing_soon', 'published', 'amended', 'upcoming')
      and (t.deadline_at is null or t.deadline_at > now()) and coalesce(m.disqualified, false) = false
      and coalesce(t.relevance_score, 0) >= 15
    order by m.total_score desc nulls last, t.relevance_score desc nulls last, t.deadline_at asc nulls last
    limit ${limit}`;
  const [{ n }] = await tx`select count(*)::int as n from public.tenders t where t.duplicate_of is null and t.country_code = ${country}
      and ${tx.unsafe(EFFECTIVE_STATUS())} in ('open', 'closing_soon', 'published', 'amended', 'upcoming')`;
  return { rows, activeCount: n as number };
}
