import { TenderExplorer } from "@/components/tenders/explorer";
import { pickParams } from "@/lib/utils";

export const metadata = { title: "Global tender explorer" };

export default async function TendersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = pickParams(await searchParams);
  return (
    <TenderExplorer
      params={params}
      basePath="/tenders"
      eyebrow="Market Intelligence"
      title="Global tender explorer"
      description="Procurement notices from official public sources, classified for solar, renewable and electrical relevance. Every record links to its official source."
    />
  );
}
