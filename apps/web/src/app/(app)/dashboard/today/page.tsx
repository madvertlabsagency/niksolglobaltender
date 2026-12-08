import { TenderExplorer } from "@/components/tenders/explorer";
import { pickParams } from "@/lib/utils";

export const metadata = { title: "Today's opportunities" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = pickParams(await searchParams);
  return <TenderExplorer params={{ sort: "first_seen", relevant: "1", ...params }} basePath="/dashboard/today" eyebrow="Command Center" title="Today's opportunities" description="Relevant tenders first collected in the last 48 hours, newest first." />;
}
