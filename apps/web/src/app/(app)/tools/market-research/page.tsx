import { Unavailable } from "@/components/data/data-page";

export const metadata = { title: "Market researcher" };

export default function Page() {
  return <Unavailable eyebrow={"Intelligence Tools"} title={"Market researcher"} description={"Answers questions about a market from collected tenders and awards."} reason={"This tool needs an AI provider, which is not configured yet (Administration \u2192 AI settings). Nothing here is simulated; the rule-based tools below work now."} alternatives={[{"label": "Country intelligence", "href": "/countries", "text": "Active tenders and awards by country."}, {"label": "Competitor analysis", "href": "/competitors", "text": "Who wins solar contracts where."}, {"label": "Buyer intelligence", "href": "/buyers", "text": "Which buyers tender relevant work."}]} />;
}
