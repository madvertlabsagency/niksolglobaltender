import { TenderExplorer } from "@/components/tenders/explorer";
import { pickParams } from "@/lib/utils";

export const metadata = { title: "Operations and maintenance opportunities" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = pickParams(await searchParams);
  return (
    <TenderExplorer params={{ sort: "score", ...params }} forced={{ industry: "om", status: "upcoming,published,open,amended,closing_soon" }} basePath="/opportunities/om" eyebrow="Opportunity Engine"
      title="Operations and maintenance opportunities" description="Operation and maintenance contracts for solar, power and electrical assets." />
  );
}
