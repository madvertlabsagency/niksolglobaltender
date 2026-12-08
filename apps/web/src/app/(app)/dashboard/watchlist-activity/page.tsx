import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Watchlist activity" };

const SQL = "select t.id, t.title, t.country_code, c.name as country_name, t.deadline_at, m.user_status, t.last_seen_at from public.opportunity_matches m join public.tenders t on t.id = m.tender_id left join public.countries c on c.code = t.country_code where m.organization_id = $1 and m.user_status in ('saved','pursuing') order by t.last_seen_at desc nulls last";
const COLS: Col[] = [{"h": "Tender", "f": "title", "kind": "link", "href": "/tenders/{id}"}, {"h": "Country", "f": "country_code", "kind": "flag"}, {"h": "Status", "f": "user_status", "kind": "badge"}, {"h": "Deadline", "f": "deadline_at", "kind": "date"}, {"h": "Last updated at source", "f": "last_seen_at", "kind": "datetime"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Command Center"} title={"Watchlist activity"} description={"Tenders your team saved or is pursuing, most recently updated first."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "Nothing on the watchlist yet", description: "Use Save on any tender to follow it here." }} />
  );
}
