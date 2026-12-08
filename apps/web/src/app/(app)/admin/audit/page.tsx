import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Audit logs" };

const SQL = "select a.id, a.action, a.entity_type, a.created_at, coalesce(u.full_name, u.email, a.actor_type) as actor from public.audit_logs a left join public.users u on u.id = a.actor_id where a.organization_id = $1 order by a.created_at desc";
const COLS: Col[] = [{"h": "Action", "f": "action", "kind": "mono"}, {"h": "Entity", "f": "entity_type", "kind": "badge"}, {"h": "By", "f": "actor"}, {"h": "When", "f": "created_at", "kind": "datetime"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Administration"} title={"Audit logs"} description={"Every significant action in this organization."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No audit entries yet", description: "" }} />
  );
}
