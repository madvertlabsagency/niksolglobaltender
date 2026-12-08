import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Outreach center" };

const SQL = "select d.id, d.subject, d.channel, d.status, d.created_at, co.name as company from public.outreach_drafts d left join public.crm_companies co on co.id = d.company_id where d.organization_id = $1 order by d.created_at desc";
const COLS: Col[] = [{"h": "Subject", "f": "subject", "sub": "company"}, {"h": "Channel", "f": "channel", "kind": "badge"}, {"h": "Status", "f": "status", "kind": "badge"}, {"h": "Created", "f": "created_at", "kind": "datetime"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Business Development"} title={"Outreach center"} description={"Outreach drafts. Nothing is sent automatically: every message needs a manager's approval first."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No outreach drafts", description: "Drafts are created from subcontracting leads and partner profiles. Sending requires approval and an email provider." }} />
  );
}
