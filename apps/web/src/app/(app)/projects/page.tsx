import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Upcoming projects" };

const SQL = "select p.id, p.name, p.country_code, c.name as country_name, p.status, p.approval_date, p.total_amount, p.currency, p.source_url, f.name as funder from public.procurement_projects p left join public.countries c on c.code = p.country_code left join public.funding_organizations f on f.id = p.funding_organization_id where ($2::text is null or p.name ilike '%' || $2 || '%') order by coalesce(p.relevance_score,0) desc, p.approval_date desc nulls last";
const COLS: Col[] = [{"h": "Project", "f": "name", "sub": "funder"}, {"h": "Country", "f": "country_code", "kind": "flag"}, {"h": "Status", "f": "status", "kind": "badge"}, {"h": "Approved", "f": "approval_date", "kind": "date"}, {"h": "Amount", "f": "total_amount", "kind": "money", "cur": "currency"}, {"h": "Source", "f": "source_url", "kind": "ext"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Market Intelligence"} title={"Upcoming projects"} description={"Funded projects that will generate tenders, from development bank project data."} sql={SQL} cols={COLS} searchParams={searchParams}
      searchable="Search projects" 
      empty={{ title: "No projects", description: "" }} />
  );
}
