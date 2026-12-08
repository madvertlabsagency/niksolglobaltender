import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "New contract awards" };

const SQL = "select a.id, a.title, a.country_code, c.name as country_name, a.award_date, a.amount, a.currency, a.source_url, (select string_agg(distinct coalesce(ct.name, s.supplier_name_raw), ', ') from public.contract_award_suppliers s left join public.contractors ct on ct.id = s.contractor_id where s.award_id = a.id) as winners from public.contract_awards a left join public.countries c on c.code = a.country_code where a.duplicate_of is null and coalesce(a.relevance_score, 0) >= 15 and a.award_date > current_date - 30 and ($2::text is null or a.title ilike '%' || $2 || '%') order by a.award_date desc nulls last";
const COLS: Col[] = [{"h": "Award", "f": "title", "sub": "winners"}, {"h": "Country", "f": "country_code", "kind": "flag"}, {"h": "Awarded", "f": "award_date", "kind": "date"}, {"h": "Amount", "f": "amount", "kind": "money", "cur": "currency"}, {"h": "Source", "f": "source_url", "kind": "ext"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Command Center"} title={"New contract awards"} description={"Relevant contracts awarded in the last 30 days: the firms that won are subcontracting and partnership leads."} sql={SQL} cols={COLS} searchParams={searchParams}
      searchable="Search award titles" 
      empty={{ title: "No relevant awards in the last 30 days", description: "New awards appear as the collectors run." }} />
  );
}
