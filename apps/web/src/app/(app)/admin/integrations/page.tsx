import { Unavailable } from "@/components/data/data-page";

export const metadata = { title: "Integrations" };

export default function Page() {
  return <Unavailable eyebrow={"Administration"} title={"Integrations"} description={"Connected services."} reason={"Connected now: Supabase (database and sign-in) and Vercel (hosting). Not yet connected: email delivery for digests and approved outreach, and scheduled collection."} alternatives={[{"label": "Source management", "href": "/admin/sources", "text": "Official data sources."}, {"label": "Application settings", "href": "/admin/settings", "text": "WhatsApp sharing number."}]} />;
}
