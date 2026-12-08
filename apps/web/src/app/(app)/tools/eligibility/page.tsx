import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Eligibility checker" };

const SQL = "select t.id, t.title, t.country_code, c.name as country_name, m.eligibility_status, m.total_score from public.opportunity_matches m join public.tenders t on t.id = m.tender_id left join public.countries c on c.code = t.country_code where m.organization_id = $1 and not m.disqualified and public.effective_tender_status(t.lifecycle_status, t.deadline_at, t.notice_kind, t.published_at, now()) in ('open','closing_soon','published','amended','upcoming') and (t.deadline_at is null or t.deadline_at > now()) order by m.total_score desc";
const COLS: Col[] = [{"h": "Tender", "f": "title", "kind": "link", "href": "/tenders/{id}"}, {"h": "Country", "f": "country_code", "kind": "flag"}, {"h": "Eligibility", "f": "eligibility_status", "kind": "badge"}, {"h": "Match", "f": "total_score", "kind": "score"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Intelligence Tools"} title={"Eligibility checker"} description={"Open opportunities and their eligibility status. Open a tender and press \u201cCheck eligibility\u201d to assess it against NIKSOL's verified profile."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No open opportunities to check", description: "" }} />
  );
}
