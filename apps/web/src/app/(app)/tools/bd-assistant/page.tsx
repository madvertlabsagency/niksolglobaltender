import { Unavailable } from "@/components/data/data-page";

export const metadata = { title: "BD assistant" };

export default function Page() {
  return <Unavailable eyebrow={"Intelligence Tools"} title={"BD assistant"} description={"Drafts introductions and capability statements from verified profile facts."} reason={"This tool needs an AI provider, which is not configured yet (Administration \u2192 AI settings). Nothing here is simulated; the rule-based tools below work now."} alternatives={[{"label": "Subcontracting playbook", "href": "/opportunities/subcontracting", "text": "Step-by-step approach for each lead."}, {"label": "Company capability profile", "href": "/tools/company-profile", "text": "The verified facts any draft would use."}]} />;
}
