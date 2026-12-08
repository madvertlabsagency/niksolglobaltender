import { Unavailable } from "@/components/data/data-page";

export const metadata = { title: "Tender analyst" };

export default function Page() {
  return <Unavailable eyebrow={"Intelligence Tools"} title={"Tender analyst"} description={"Reads a tender's documents and summarises scope, requirements and risks."} reason={"This tool needs an AI provider, which is not configured yet (Administration \u2192 AI settings). Nothing here is simulated; the rule-based tools below work now."} alternatives={[{"label": "Tender detail and PDF brief", "href": "/tenders", "text": "Requirements extracted from the notice with quoted sources, and a one-page PDF."}, {"label": "Eligibility checker", "href": "/tools/eligibility", "text": "Rule-based checks against NIKSOL's verified facts."}, {"label": "NIKSOL matches", "href": "/opportunities", "text": "Explainable scores and a recommended route for every tender."}]} />;
}
