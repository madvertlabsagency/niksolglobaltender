import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Data quality" };

const SQL = "select e.id, s.name, e.stage, e.error_type, e.error_message, e.status, e.created_at from public.ingestion_errors e join public.procurement_sources s on s.id = e.source_id order by e.created_at desc";
const COLS: Col[] = [{"h": "Source", "f": "name", "sub": "error_message"}, {"h": "Stage", "f": "stage", "kind": "badge"}, {"h": "Type", "f": "error_type", "kind": "mono"}, {"h": "Status", "f": "status", "kind": "badge"}, {"h": "When", "f": "created_at", "kind": "datetime"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Administration"} title={"Data quality"} description={"Records the collectors could not fetch or parse. Failures are logged, never filled in."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No ingestion errors", description: "" }} />
  );
}
