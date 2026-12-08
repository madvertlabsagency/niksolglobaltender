import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Revenue tracking" };

const SQL = "select t.id, t.title, t.country_code, c.name as country_name, ta.result_at, ta.bid_amount, ta.currency from public.tender_applications ta join public.tenders t on t.id = ta.tender_id left join public.countries c on c.code = t.country_code where ta.organization_id = $1 and ta.status = 'won' order by ta.result_at desc nulls last";
const COLS: Col[] = [{"h": "Tender", "f": "title", "kind": "link", "href": "/tenders/{id}"}, {"h": "Country", "f": "country_code", "kind": "flag"}, {"h": "Won on", "f": "result_at", "kind": "date"}, {"h": "Contract value", "f": "bid_amount", "kind": "money", "cur": "currency"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Business Development"} title={"Revenue tracking"} description={"Won bids and their value."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No won bids recorded yet", description: "Mark a tender as Won in the application pipeline to record it here." }} />
  );
}
