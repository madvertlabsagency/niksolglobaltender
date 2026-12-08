import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Contractor intelligence" };

const SQL = "select ct.id, ct.name, ct.country_code, c.name as country_name, ct.relevant_award_count, ct.total_award_value_usd, ct.last_award_date from public.contractors ct left join public.countries c on c.code = ct.country_code where ($2::text is null or ct.name ilike '%' || $2 || '%') order by ct.relevant_award_count desc nulls last, ct.last_award_date desc nulls last";
const COLS: Col[] = [{"h": "Firm", "f": "name"}, {"h": "Country", "f": "country_code", "kind": "flag"}, {"h": "Relevant awards", "f": "relevant_award_count", "kind": "num"}, {"h": "Total awarded (USD)", "f": "total_award_value_usd", "kind": "usd"}, {"h": "Last award", "f": "last_award_date", "kind": "date"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Market Intelligence"} title={"Contractor intelligence"} description={"Firms that won contracts in official award data, with their relevant track record."} sql={SQL} cols={COLS} searchParams={searchParams}
      searchable="Search firms" 
      empty={{ title: "No contractors match", description: "" }} />
  );
}
