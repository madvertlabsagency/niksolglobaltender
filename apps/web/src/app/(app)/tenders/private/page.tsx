import { DataPage, type Col } from "@/components/data/data-page";
import { PrivateTenderForm } from "@/components/leads/forms";

export const metadata = { title: "Private tenders" };

const SQL = `select t.id, t.title, pe.name as buyer, t.location, t.deadline_at, t.estimated_value, t.currency, m.total_score, t.created_at
  from public.tenders t join public.procurement_sources s on s.id = t.source_id and s.key = 'manual_private_tenders'
  left join public.procuring_entities pe on pe.id = t.procuring_entity_id
  left join public.opportunity_matches m on m.tender_id = t.id and m.organization_id = $1
  order by t.deadline_at desc nulls last`;
const COLS: Col[] = [
  { h: "Tender", f: "title", kind: "link", href: "/tenders/{id}", sub: "buyer" },
  { h: "City", f: "location" },
  { h: "Closing", f: "deadline_at", kind: "datetime" },
  { h: "Estimated value", f: "estimated_value", kind: "money", cur: "currency" },
  { h: "Match", f: "total_score", kind: "score" },
];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DataPage eyebrow="Market Intelligence" title="Private sector tenders"
      description="Non-government tenders: private universities, hospitals, factories, banks, telecoms, housing societies, NGOs and companies. These appear in newspapers or on the buyer's own website, not on government portals, so add each one here with the newspaper and date or the link. They are labelled Private sector, scored for NIKSOL and tracked like any other tender."
      sql={SQL} cols={COLS} searchParams={searchParams} notice={<PrivateTenderForm />}
      empty={{ title: "No private tenders yet", description: "Add the first one with the form above." }} />
  );
}
