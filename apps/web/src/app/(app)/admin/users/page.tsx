import { DataPage, type Col } from "@/components/data/data-page";
import { Notice } from "@/components/ui/states";

export const metadata = { title: "User management" };

const SQL = "select u.id, coalesce(u.full_name, u.email) as name, u.email, m.role, m.status, u.last_seen_at from public.organization_members m join public.users u on u.id = m.user_id where m.organization_id = $1 order by m.created_at";
const COLS: Col[] = [{"h": "User", "f": "name", "sub": "email"}, {"h": "Role", "f": "role", "kind": "badge"}, {"h": "Status", "f": "status", "kind": "badge"}, {"h": "Last seen", "f": "last_seen_at", "kind": "datetime"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Administration"} title={"User management"} description={"Members of this organization."} sql={SQL} cols={COLS} searchParams={searchParams}
       notice={<Notice tone="info">To add a teammate, ask the platform administrator to send an invitation with their email and role. They then receive a login; sign-up is closed to the public.</Notice>}
      empty={{ title: "No members", description: "" }} />
  );
}
