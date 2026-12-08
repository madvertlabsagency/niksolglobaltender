import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Data source health" };

const SQL = "select s.id, s.name, s.organization_name, s.status, s.enabled, s.last_successful_run_at, s.next_run_at, s.total_records_collected, s.failure_count, s.official_website, s.refresh_frequency from public.procurement_sources s order by s.enabled desc, s.name";
const COLS: Col[] = [{"h": "Source", "f": "name", "sub": "organization_name"}, {"h": "Status", "f": "status", "kind": "badge"}, {"h": "Last successful run", "f": "last_successful_run_at", "kind": "datetime"}, {"h": "Records", "f": "total_records_collected", "kind": "num"}, {"h": "Failures", "f": "failure_count", "kind": "num"}, {"h": "Website", "f": "official_website", "kind": "ext"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Command Center"} title={"Data source health"} description={"Every official source the platform collects from, with its latest run."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No sources configured", description: "" }} />
  );
}
