import { TenderExplorer } from "@/components/tenders/explorer";
import { pickParams } from "@/lib/utils";

export const metadata = { title: "Direct bidding opportunities" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = pickParams(await searchParams);
  return (
    <TenderExplorer params={{ sort: "score", ...params }} forced={{ route: "direct", status: "upcoming,published,open,amended,closing_soon" }} basePath="/opportunities/direct" eyebrow="Opportunity Engine"
      title="Direct bidding opportunities" description="Open tenders where NIKSOL could bid directly, ranked by the direct-bid score." />
  );
}
