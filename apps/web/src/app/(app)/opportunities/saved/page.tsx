import Link from "next/link";
import { TenderExplorer } from "@/components/tenders/explorer";
import { pickParams } from "@/lib/utils";

export const metadata = { title: "Saved opportunities" };

export default async function SavedPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = pickParams(await searchParams);
  return (
    <TenderExplorer params={{ sort: "deadline", ...params }} forced={{ mine: "saved" }} basePath="/opportunities/saved" eyebrow="Opportunity Engine"
      title="Saved opportunities" description="Tenders your team saved for a closer look. Move promising ones into the application pipeline."
      emptyHint={<>Nothing saved yet. Use <strong>Save</strong> on any tender in the <Link className="underline" href="/tenders">tender explorer</Link>.</>} />
  );
}
