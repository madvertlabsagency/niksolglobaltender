import { DataPage, type Col } from "@/components/data/data-page";
import { Notice } from "@/components/ui/states";

export const metadata = { title: "Collection jobs" };

const SQL = "select r.id, s.name, r.run_type, r.status, r.started_at, r.finished_at, r.records_new, r.records_updated, r.records_failed, r.error_message from public.source_sync_runs r join public.procurement_sources s on s.id = r.source_id order by r.started_at desc";
const COLS: Col[] = [{"h": "Source", "f": "name", "sub": "error_message"}, {"h": "Type", "f": "run_type", "kind": "badge"}, {"h": "Status", "f": "status", "kind": "badge"}, {"h": "Started", "f": "started_at", "kind": "datetime"}, {"h": "New", "f": "records_new", "kind": "num"}, {"h": "Updated", "f": "records_updated", "kind": "num"}, {"h": "Failed", "f": "records_failed", "kind": "num"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Administration"} title={"Collection jobs"} description={"Recent collection runs."} sql={SQL} cols={COLS} searchParams={searchParams}
       notice={<Notice tone="info">Automatic scheduled collection on the hosted platform is being set up. Until then, data is refreshed by running the collectors manually.</Notice>}
      empty={{ title: "No collection runs yet", description: "" }} />
  );
}
