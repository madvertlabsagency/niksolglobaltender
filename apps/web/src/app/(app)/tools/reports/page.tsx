import { Unavailable } from "@/components/data/data-page";

export const metadata = { title: "Reports" };

export default function Page() {
  return <Unavailable eyebrow={"Intelligence Tools"} title={"Reports"} description={"Exports available now."} reason={"Scheduled email reports are not set up yet. These exports work now:"} alternatives={[{"label": "Tender CSV export", "href": "/tenders", "text": "Use Export CSV on any filtered tender list."}, {"label": "Tender PDF brief", "href": "/tenders", "text": "Download details on any tender for a one-page PDF."}, {"label": "Pipeline value", "href": "/dashboard/pipeline", "text": "Bid pipeline by stage."}]} />;
}
