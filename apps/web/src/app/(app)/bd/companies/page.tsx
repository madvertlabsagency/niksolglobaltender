import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Companies" };

const SQL = "select co.id, co.name, co.country_code, c.name as country_name, co.company_type, co.relationship, co.website from public.crm_companies co left join public.countries c on c.code = co.country_code where co.organization_id = $1 order by co.updated_at desc";
const COLS: Col[] = [{"h": "Company", "f": "name"}, {"h": "Country", "f": "country_code", "kind": "flag"}, {"h": "Type", "f": "company_type", "kind": "badge"}, {"h": "Relationship", "f": "relationship", "kind": "badge"}, {"h": "Website", "f": "website", "kind": "ext"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Business Development"} title={"Companies"} description={"Companies in your CRM: primes, partners, suppliers and clients."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No companies yet", description: "Creating these records from this page is coming next. Until then, track bids under Opportunity Engine \u2192 Tender applications. Contractors from award data are under Market Intelligence \u2192 Contractor intelligence." }} />
  );
}
