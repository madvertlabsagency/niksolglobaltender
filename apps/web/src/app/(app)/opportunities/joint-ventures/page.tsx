import { TenderExplorer } from "@/components/tenders/explorer";
import { pickParams } from "@/lib/utils";

export const metadata = { title: "Joint venture opportunities" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = pickParams(await searchParams);
  return (
    <TenderExplorer params={{ sort: "score", ...params }} forced={{ route: "jv", status: "upcoming,published,open,amended,closing_soon" }} basePath="/opportunities/joint-ventures" eyebrow="Opportunity Engine"
      title="Joint venture opportunities" description="Open tenders where a JV or consortium improves NIKSOL's position: contracts above the preferred size, or markets without NIKSOL delivery experience." />
  );
}
