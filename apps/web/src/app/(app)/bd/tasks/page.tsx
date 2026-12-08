import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Tasks" };

const SQL = "select tk.id, tk.title, tk.description, tk.status, tk.priority, tk.due_at, coalesce(u.full_name, u.email) as assignee from public.tasks tk left join public.users u on u.id = tk.assignee_id where tk.organization_id = $1 order by tk.due_at asc nulls last";
const COLS: Col[] = [{"h": "Task", "f": "title", "sub": "description"}, {"h": "Status", "f": "status", "kind": "badge"}, {"h": "Priority", "f": "priority", "kind": "badge"}, {"h": "Due", "f": "due_at", "kind": "datetime"}, {"h": "Assignee", "f": "assignee"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Business Development"} title={"Tasks"} description={"All team tasks."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No tasks yet", description: "Set a deadline reminder on any tender to create a task." }} />
  );
}
