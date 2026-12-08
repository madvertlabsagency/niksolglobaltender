import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Competitor analysis" };

const SQL = "select ct.id, ct.name, ct.country_code, c.name as country_name, ct.relevant_award_count, ct.total_award_value_usd, ct.last_award_date from public.contractors ct left join public.countries c on c.code = ct.country_code where ct.relevant_award_count > 0 and ($2::text is null or ct.name ilike '%' || $2 || '%') order by ct.relevant_award_count desc, ct.total_award_value_usd desc nulls last";
const COLS: Col[] = [{"h": "Firm", "f": "name"}, {"h": "Country", "f": "country_code", "kind": "flag"}, {"h": "Relevant awards", "f": "relevant_award_count", "kind": "num"}, {"h": "Total awarded (USD)", "f": "total_award_value_usd", "kind": "usd"}, {"h": "Last award", "f": "last_award_date", "kind": "date"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Market Intelligence"} title={"Competitor analysis"} description={"Firms most often winning solar and energy contracts in monitored markets: likely competitors, and potential JV partners or primes to subcontract to."} sql={SQL} cols={COLS} searchParams={searchParams}
      searchable="Search firms" 
      empty={{ title: "No competitors identified yet", description: "" }} />
  );
}
