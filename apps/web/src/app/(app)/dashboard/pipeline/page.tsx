import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Pipeline value" };

const SQL = "select ta.status as id, ta.status, count(*) as tenders, sum(public.convert_to_usd(ta.bid_amount, ta.currency, current_date)) as bid_usd, sum(public.convert_to_usd(t.estimated_value, t.currency, coalesce(t.published_at::date, current_date))) as est_usd from public.tender_applications ta join public.tenders t on t.id = ta.tender_id where ta.organization_id = $1 group by ta.status order by 2";
const COLS: Col[] = [{"h": "Stage", "f": "status", "kind": "badge"}, {"h": "Tenders", "f": "tenders", "kind": "num"}, {"h": "Our bid amounts (USD)", "f": "bid_usd", "kind": "usd"}, {"h": "Estimated contract value (USD)", "f": "est_usd", "kind": "usd"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Command Center"} title={"Pipeline value"} description={"Tenders in the bid pipeline by stage, with the bid amount where it has been entered."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "The bid pipeline is empty", description: "Open a tender and choose a stage under Application pipeline to start tracking it." }} />
  );
}
