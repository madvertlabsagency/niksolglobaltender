import { TenderExplorer } from "@/components/tenders/explorer";
import { pickParams } from "@/lib/utils";

export const metadata = { title: "Consultancy opportunities" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = pickParams(await searchParams);
  return (
    <TenderExplorer params={{ sort: "score", ...params }} forced={{ industry: "engineering_consultancy", status: "upcoming,published,open,amended,closing_soon" }} basePath="/opportunities/consultancy" eyebrow="Opportunity Engine"
      title="Consultancy opportunities" description="Engineering consultancy, feasibility studies, supervision and project management assignments in the energy sector." />
  );
}
