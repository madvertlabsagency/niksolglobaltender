import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "CRM pipeline" };

const SQL = "select o.id, o.title, o.stage, o.opportunity_type, o.estimated_value, o.currency, o.expected_close_date, co.name as company from public.crm_opportunities o left join public.crm_companies co on co.id = o.company_id where o.organization_id = $1 order by o.updated_at desc";
const COLS: Col[] = [{"h": "Opportunity", "f": "title", "sub": "company"}, {"h": "Stage", "f": "stage", "kind": "badge"}, {"h": "Type", "f": "opportunity_type", "kind": "badge"}, {"h": "Value", "f": "estimated_value", "kind": "money", "cur": "currency"}, {"h": "Expected close", "f": "expected_close_date", "kind": "date"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Business Development"} title={"CRM pipeline"} description={"Business development opportunities across the 15 CRM stages."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No CRM opportunities yet", description: "Tender bids are tracked under Opportunity Engine \u2192 Tender applications. Creating these records from this page is coming next." }} />
  );
}
