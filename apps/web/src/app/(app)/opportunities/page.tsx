import { TenderExplorer } from "@/components/tenders/explorer";
import { pickParams } from "@/lib/utils";

export const metadata = { title: "NIKSOL matches" };

export default async function MatchesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = pickParams(await searchParams);
  return (
    <TenderExplorer params={{ sort: "score", status: "upcoming,published,open,amended,closing_soon", ...params }} basePath="/opportunities" eyebrow="Opportunity Engine"
      title="NIKSOL matches"
      description="Active opportunities ranked by explainable fit with NIKSOL's services and verified profile. Scores show fit, not the chance of winning — open any record for the full breakdown." />
  );
}
