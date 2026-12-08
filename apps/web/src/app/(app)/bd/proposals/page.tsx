import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Proposals" };

const SQL = "select t.id, t.title, t.country_code, c.name as country_name, ta.status, t.deadline_at, ta.bid_amount, ta.currency from public.tender_applications ta join public.tenders t on t.id = ta.tender_id left join public.countries c on c.code = t.country_code where ta.organization_id = $1 and ta.status in ('preparing','internal_review','submitted','waiting_result') order by t.deadline_at nulls last";
const COLS: Col[] = [{"h": "Tender", "f": "title", "kind": "link", "href": "/tenders/{id}"}, {"h": "Country", "f": "country_code", "kind": "flag"}, {"h": "Stage", "f": "status", "kind": "badge"}, {"h": "Deadline", "f": "deadline_at", "kind": "date"}, {"h": "Our bid", "f": "bid_amount", "kind": "money", "cur": "currency"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Business Development"} title={"Proposals"} description={"Bids being prepared or submitted."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No proposals in progress", description: "Move a tender to Preparing in the application pipeline to see it here." }} />
  );
}
