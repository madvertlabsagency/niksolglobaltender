import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Notifications" };

const SQL = "select n.id, n.title, n.body, n.event_type, n.created_at, coalesce(u.full_name, u.email) as recipient from public.notifications n left join public.users u on u.id = n.user_id where n.organization_id = $1 order by n.created_at desc";
const COLS: Col[] = [{"h": "Notification", "f": "title", "sub": "body"}, {"h": "Type", "f": "event_type", "kind": "badge"}, {"h": "To", "f": "recipient"}, {"h": "Sent", "f": "created_at", "kind": "datetime"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Administration"} title={"Notifications"} description={"Notifications sent to members of this organization."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No notifications yet", description: "Mentions, comments, pipeline moves and high matches create notifications." }} />
  );
}
