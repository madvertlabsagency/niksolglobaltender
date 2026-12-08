import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Daily intelligence briefing" };

const SQL = "select t.id, t.title, t.country_code, c.name as country_name, t.deadline_at, m.total_score, m.best_route from public.tenders t left join public.countries c on c.code = t.country_code left join public.opportunity_matches m on m.tender_id = t.id and m.organization_id = $1 where t.duplicate_of is null and t.is_demo = false and coalesce(t.relevance_score,0) >= 15 and t.first_seen_at > now() - interval '24 hours' order by m.total_score desc nulls last, t.relevance_score desc";
const COLS: Col[] = [{"h": "Tender", "f": "title", "kind": "link", "href": "/tenders/{id}"}, {"h": "Country", "f": "country_code", "kind": "flag"}, {"h": "Route", "f": "best_route", "kind": "badge"}, {"h": "Deadline", "f": "deadline_at", "kind": "date"}, {"h": "Match", "f": "total_score", "kind": "score"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Command Center"} title={"Daily intelligence briefing"} description={"Relevant tenders first collected in the last 24 hours, best match first."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "Nothing new in the last 24 hours", description: "The briefing fills as collectors find new relevant notices. Email delivery of the briefing is not set up yet." }} />
  );
}
