import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Buyer intelligence" };

const SQL = "select pe.id, pe.name, pe.country_code, c.name as country_name, pe.entity_type, (select count(*) from public.tenders t where t.procuring_entity_id = pe.id and t.duplicate_of is null and coalesce(t.relevance_score,0) >= 15) as tenders, (select count(*) from public.contract_awards a where a.procuring_entity_id = pe.id and a.duplicate_of is null and coalesce(a.relevance_score,0) >= 15) as awards from public.procuring_entities pe left join public.countries c on c.code = pe.country_code where ($2::text is null or pe.name ilike '%' || $2 || '%') order by tenders desc, awards desc, pe.name";
const COLS: Col[] = [{"h": "Buyer", "f": "name", "sub": "entity_type"}, {"h": "Country", "f": "country_code", "kind": "flag"}, {"h": "Relevant tenders", "f": "tenders", "kind": "num"}, {"h": "Relevant awards", "f": "awards", "kind": "num"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Market Intelligence"} title={"Buyer intelligence"} description={"Procuring entities that publish relevant tenders or award relevant contracts."} sql={SQL} cols={COLS} searchParams={searchParams}
      searchable="Search buyers" 
      empty={{ title: "No buyers match", description: "" }} />
  );
}
