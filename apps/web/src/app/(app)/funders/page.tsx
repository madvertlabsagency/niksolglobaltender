import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Funding organizations" };

const SQL = "select f.id, f.name, f.code, f.org_type, f.website, (select count(*) from public.tenders t where t.funding_organization_id = f.id and t.duplicate_of is null and coalesce(t.relevance_score,0) >= 15) as tenders, (select count(*) from public.contract_awards a where a.funding_organization_id = f.id and a.duplicate_of is null and coalesce(a.relevance_score,0) >= 15) as awards from public.funding_organizations f order by tenders desc, f.name";
const COLS: Col[] = [{"h": "Funder", "f": "name", "sub": "code"}, {"h": "Type", "f": "org_type", "kind": "badge"}, {"h": "Relevant tenders", "f": "tenders", "kind": "num"}, {"h": "Relevant awards", "f": "awards", "kind": "num"}, {"h": "Website", "f": "website", "kind": "ext"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Market Intelligence"} title={"Funding organizations"} description={"Development banks and funders behind the collected tenders and awards."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No funders", description: "" }} />
  );
}
