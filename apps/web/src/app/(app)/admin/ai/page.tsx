import { Unavailable } from "@/components/data/data-page";

export const metadata = { title: "AI settings" };

export default function Page() {
  return <Unavailable eyebrow={"Administration"} title={"AI settings"} description={"Choose the AI provider for analysis tools."} reason={"No AI provider is configured (AI_PROVIDER=none). The platform runs fully on rule-based matching and extraction. To enable AI tools, add AI_PROVIDER and the provider's API key in the hosting environment variables."} alternatives={[{"label": "Application settings", "href": "/admin/settings", "text": "WhatsApp sharing and other settings."}]} />;
}
