import "server-only";
import type { Tx } from "../db";

export async function filterOptions(tx: Tx) {
  const [countries, regions, industries, funders, sources, categories] = await Promise.all([
    tx`select c.code, c.name, c.priority_tier, c.collection_enabled from public.countries c
       where c.collection_enabled or exists (select 1 from public.tenders t where t.country_code = c.code) order by c.name`,
    tx`select code, name from public.regions order by sort_order`,
    tx`select code, name from public.industries order by sort_order`,
    tx`select code, name from public.funding_organizations order by name`,
    tx`select key, name, status::text from public.procurement_sources where enabled order by name`,
    tx`select distinct procurement_category as v from public.tenders where procurement_category is not null order by 1 limit 50`,
  ]);
  return {
    countries: countries.map((c) => ({ code: (c.code as string).trim(), name: c.name as string, tier: c.priority_tier as number | null, enabled: c.collection_enabled as boolean })),
    regions: regions as unknown as { code: string; name: string }[],
    industries: industries as unknown as { code: string; name: string }[],
    funders: funders as unknown as { code: string; name: string }[],
    sources: sources as unknown as { key: string; name: string; status: string }[],
    categories: categories.map((c) => c.v as string),
  };
}
export type FilterOptions = Awaited<ReturnType<typeof filterOptions>>;

export const NOTICE_KINDS: [string, string][] = [
  ["invitation_for_bids", "Invitation for bids"], ["request_for_quotation", "Request for quotation"], ["request_for_proposal", "Request for proposal"],
  ["request_for_expression_of_interest", "Expression of interest"], ["prequalification", "Prequalification"], ["general_procurement_notice", "General procurement notice"],
  ["specific_procurement_notice", "Specific procurement notice"], ["procurement_plan", "Procurement plan"], ["contract_award_notice", "Contract award notice"],
  ["request_for_information", "Request for information"], ["other", "Other"],
];
