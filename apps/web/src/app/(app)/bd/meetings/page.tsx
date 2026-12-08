import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Meetings" };

const SQL = "select a.id, a.subject, a.scheduled_at, a.occurred_at, a.location, a.outcome from public.crm_activities a where a.organization_id = $1 and a.activity_type = 'meeting' order by coalesce(a.scheduled_at, a.occurred_at) desc";
const COLS: Col[] = [{"h": "Meeting", "f": "subject", "sub": "outcome"}, {"h": "Scheduled", "f": "scheduled_at", "kind": "datetime"}, {"h": "Held", "f": "occurred_at", "kind": "datetime"}, {"h": "Location", "f": "location"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Business Development"} title={"Meetings"} description={"Meetings logged against companies and opportunities."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No meetings logged", description: "Creating these records from this page is coming next. Until then, track bids under Opportunity Engine \u2192 Tender applications." }} />
  );
}
