import { Unavailable } from "@/components/data/data-page";

export const metadata = { title: "Bid/no-bid advisor" };

export default function Page() {
  return <Unavailable eyebrow={"Intelligence Tools"} title={"Bid/no-bid advisor"} description={"Weighs a tender against NIKSOL's profile and recommends bid or no-bid with reasons."} reason={"This tool needs an AI provider, which is not configured yet (Administration \u2192 AI settings). Nothing here is simulated; the rule-based tools below work now. Each tender's match panel already gives a rule-based route and next action."} alternatives={[{"label": "Tender detail and PDF brief", "href": "/tenders", "text": "Requirements extracted from the notice with quoted sources, and a one-page PDF."}, {"label": "Eligibility checker", "href": "/tools/eligibility", "text": "Rule-based checks against NIKSOL's verified facts."}, {"label": "NIKSOL matches", "href": "/opportunities", "text": "Explainable scores and a recommended route for every tender."}]} />;
}
