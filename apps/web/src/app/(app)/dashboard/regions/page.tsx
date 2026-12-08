import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Regional distribution" };

const SQL = "select r.code as id, r.name, count(distinct t.id) filter (where public.effective_tender_status(t.lifecycle_status, t.deadline_at, t.notice_kind, t.published_at, now()) in ('open','closing_soon','published','amended','upcoming')) as active_tenders, (select count(*) from public.contract_awards a join public.countries c2 on c2.code = a.country_code where c2.region_code = r.code and a.duplicate_of is null and coalesce(a.relevance_score,0) >= 15 and a.award_date > current_date - 365) as awards_12m from public.regions r left join public.countries c on c.region_code = r.code left join public.tenders t on t.country_code = c.code and t.duplicate_of is null and coalesce(t.relevance_score,0) >= 15 group by r.code, r.name, r.sort_order order by r.sort_order";
const COLS: Col[] = [{"h": "Region", "f": "name"}, {"h": "Active tenders", "f": "active_tenders", "kind": "num"}, {"h": "Awards (12 months)", "f": "awards_12m", "kind": "num"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Command Center"} title={"Regional distribution"} description={"Active relevant tenders and awards from the last year, by region."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No regional data", description: "Regions appear once tenders are collected." }} />
  );
}
