import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "JV and partner finder" };

const SQL = "select pp.id, ct.name, ct.country_code, c.name as country_name, pp.partnership_status, pp.strategic_fit_score, pp.fit_rationale from public.partner_profiles pp join public.contractors ct on ct.id = pp.contractor_id left join public.countries c on c.code = ct.country_code where pp.organization_id = $1 order by pp.strategic_fit_score desc nulls last";
const COLS: Col[] = [{"h": "Firm", "f": "name", "sub": "fit_rationale"}, {"h": "Country", "f": "country_code", "kind": "flag"}, {"h": "Status", "f": "partnership_status", "kind": "badge"}, {"h": "Fit", "f": "strategic_fit_score", "kind": "score"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Business Development"} title={"JV and partner finder"} description={"Firms reviewed as potential JV partners for work outside Pakistan."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No partners reviewed yet", description: "To find candidates now, open Market Intelligence \u2192 Competitor analysis and filter by country: firms that win solar contracts there are the natural JV partners." }} />
  );
}
