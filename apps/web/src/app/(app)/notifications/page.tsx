import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Your notifications" };

const SQL = "select n.id, n.title, n.body, n.event_type, n.created_at, n.link_path from public.notifications n where n.user_id = auth.uid() and n.organization_id = $1 order by n.created_at desc";
const COLS: Col[] = [{"h": "Notification", "f": "title", "kind": "link", "href": "{link_path}", "sub": "body"}, {"h": "Type", "f": "event_type", "kind": "badge"}, {"h": "When", "f": "created_at", "kind": "datetime"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Account"} title={"Your notifications"} description={"Mentions, comments, pipeline updates and high-scoring matches."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "You're all caught up", description: "New mentions and updates will appear here." }} />
  );
}
