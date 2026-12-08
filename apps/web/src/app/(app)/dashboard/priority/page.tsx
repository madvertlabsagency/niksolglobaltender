import { TenderExplorer } from "@/components/tenders/explorer";
import { pickParams } from "@/lib/utils";

export const metadata = { title: "Priority matches" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = pickParams(await searchParams);
  return <TenderExplorer params={{ sort: "score", status: "upcoming,published,open,amended,closing_soon", ...params }} basePath="/dashboard/priority" eyebrow="Command Center" title="Priority matches" description="Open opportunities with the strongest fit for NIKSOL." />;
}
