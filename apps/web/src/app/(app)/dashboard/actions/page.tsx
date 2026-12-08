import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Recommended actions" };

const SQL = "select t.id, t.title, t.country_code, c.name as country_name, m.best_route, m.total_score, m.recommended_action from public.opportunity_matches m join public.tenders t on t.id = m.tender_id left join public.countries c on c.code = t.country_code where m.organization_id = $1 and not m.disqualified and m.best_route <> 'none' and public.effective_tender_status(t.lifecycle_status, t.deadline_at, t.notice_kind, t.published_at, now()) in ('open','closing_soon','published','amended','upcoming') and (t.deadline_at is null or t.deadline_at > now()) order by m.total_score desc";
const COLS: Col[] = [{"h": "Tender", "f": "title", "kind": "link", "href": "/tenders/{id}", "sub": "recommended_action"}, {"h": "Country", "f": "country_code", "kind": "flag"}, {"h": "Route", "f": "best_route", "kind": "badge"}, {"h": "Match", "f": "total_score", "kind": "score"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Command Center"} title={"Recommended actions"} description={"The next step for each open opportunity, from the explainable match engine."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No recommended actions", description: "Actions appear once open tenders are matched against the company profile." }} />
  );
}
