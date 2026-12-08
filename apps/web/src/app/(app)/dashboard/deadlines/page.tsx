import { TenderExplorer } from "@/components/tenders/explorer";
import { pickParams } from "@/lib/utils";

export const metadata = { title: "Upcoming deadlines" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = pickParams(await searchParams);
  return <TenderExplorer params={{ sort: "deadline", relevant: "1", status: "open,closing_soon,published,amended", ...params }} basePath="/dashboard/deadlines" eyebrow="Command Center" title="Upcoming deadlines" description="Active relevant tenders by nearest submission deadline." />;
}
