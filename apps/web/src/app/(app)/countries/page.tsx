import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Country intelligence" };

const SQL = "select c.code as id, c.code as country_code, c.name as country_name, c.name, c.priority_tier, rg.name as region, (select count(*) from public.tenders t where t.country_code = c.code and t.duplicate_of is null and coalesce(t.relevance_score,0) >= 15 and public.effective_tender_status(t.lifecycle_status, t.deadline_at, t.notice_kind, t.published_at, now()) in ('open','closing_soon','published','amended','upcoming')) as active, (select count(*) from public.contract_awards a where a.country_code = c.code and a.duplicate_of is null and coalesce(a.relevance_score,0) >= 15 and a.award_date > current_date - 365) as awards from public.countries c left join public.regions rg on rg.code = c.region_code where c.collection_enabled or exists (select 1 from public.tenders t where t.country_code = c.code) order by (c.code = 'PK') desc, active desc, c.name";
const COLS: Col[] = [{"h": "Country", "f": "name", "kind": "link", "href": "/tenders?country={id}&status=upcoming,published,open,amended,closing_soon", "sub": "region"}, {"h": "Priority tier", "f": "priority_tier", "kind": "num"}, {"h": "Active relevant tenders", "f": "active", "kind": "num"}, {"h": "Awards (12 months)", "f": "awards", "kind": "num"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Market Intelligence"} title={"Country intelligence"} description={"Monitored countries with their active relevant tenders and recent awards. Open a country to see its tenders."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No countries monitored", description: "" }} />
  );
}
