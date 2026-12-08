import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Procurement plans" };

const SQL = "select p.id, p.title, p.country_code, c.name as country_name, p.published_at, p.sector, p.source_url, p.document_url from public.procurement_plans p left join public.countries c on c.code = p.country_code order by p.published_at desc nulls last";
const COLS: Col[] = [{"h": "Plan", "f": "title", "sub": "sector"}, {"h": "Country", "f": "country_code", "kind": "flag"}, {"h": "Published", "f": "published_at", "kind": "date"}, {"h": "Source", "f": "source_url", "kind": "ext"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Market Intelligence"} title={"Procurement plans"} description={"Published procurement plans: what buyers intend to tender in the coming months."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No procurement plans collected yet", description: "" }} />
  );
}
