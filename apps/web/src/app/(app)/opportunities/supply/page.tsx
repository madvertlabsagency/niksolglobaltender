import { TenderExplorer } from "@/components/tenders/explorer";
import { pickParams } from "@/lib/utils";

export const metadata = { title: "Supply opportunities" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = pickParams(await searchParams);
  return (
    <TenderExplorer params={{ sort: "score", ...params }} forced={{ route: "supply", status: "upcoming,published,open,amended,closing_soon" }} basePath="/opportunities/supply" eyebrow="Opportunity Engine"
      title="Supply opportunities" description="Equipment supply tenders: PV modules, inverters, batteries, electrical equipment, solar lighting and pumping." />
  );
}
