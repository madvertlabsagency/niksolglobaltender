import { DataPage, type Col } from "@/components/data/data-page";

export const metadata = { title: "Contacts" };

const SQL = "select ct.id, ct.full_name, ct.job_title, co.name as company, ct.verification_status, ct.source_url from public.crm_contacts ct left join public.crm_companies co on co.id = ct.company_id where ct.organization_id = $1 order by ct.updated_at desc";
const COLS: Col[] = [{"h": "Name", "f": "full_name", "sub": "job_title"}, {"h": "Company", "f": "company"}, {"h": "Verification", "f": "verification_status", "kind": "badge"}, {"h": "Source", "f": "source_url", "kind": "ext"}];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow={"Business Development"} title={"Contacts"} description={"People at partner, prime and client companies. Only publicly listed business contacts are stored; nothing is guessed."} sql={SQL} cols={COLS} searchParams={searchParams}
       
      empty={{ title: "No contacts yet", description: "Creating these records from this page is coming next. Until then, track bids under Opportunity Engine \u2192 Tender applications." }} />
  );
}
