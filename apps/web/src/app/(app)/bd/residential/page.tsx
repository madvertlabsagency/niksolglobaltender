import Link from "next/link";
import { requireContext } from "@/lib/auth/session";
import { withUser } from "@/lib/db";
import { PageHeader, Stat } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Notice } from "@/components/ui/states";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { LeadStatusSelect, ManualLeadForm } from "@/components/leads/forms";
import { formatDate, formatNumber, humanize } from "@/lib/utils";

export const metadata = { title: "Residential leads" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireContext();
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : null;
  const [rows, counts] = await withUser(ctx.user.id, async (tx) => [
    await tx`select * from public.residential_leads where organization_id = ${ctx.org.organization_id}
             and (${status}::text is null or status = ${status}) order by created_at desc limit 200`,
    await tx`select status, count(*)::int n from public.residential_leads where organization_id = ${ctx.org.organization_id} group by status`,
  ]);
  const c = Object.fromEntries(counts.map((r) => [r.status, r.n])) as Record<string, number>;
  const total = Object.values(c).reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Business Development" title="Residential & small commercial leads"
        description="Homes, shops, offices and farms asking for solar. Leads come from the public quote page and from WhatsApp, Facebook, calls and referrals your team records."
        actions={<ManualLeadForm />} />
      <Notice tone="info">
        Share your quote page so people can ask for solar directly: <Link className="font-semibold underline" href="/get-solar" target="_blank">/get-solar</Link>.
        Put the link in your WhatsApp status, Facebook and Instagram bios, ads and Google Business profile; every request appears here.
      </Notice>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 [&>*]:min-w-0">
        <Stat label="All leads" value={formatNumber(total)} />
        <Stat label="New" value={formatNumber(c.new ?? 0)} />
        <Stat label="Quoted" value={formatNumber(c.quoted ?? 0)} />
        <Stat label="Won" value={formatNumber(c.won ?? 0)} />
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        {[["", "All"], ["new", "New"], ["contacted", "Contacted"], ["site_survey", "Site survey"], ["quoted", "Quoted"], ["won", "Won"], ["lost", "Lost"]].map(([v, l]) => (
          <Link key={v} href={v ? `/bd/residential?status=${v}` : "/bd/residential"}
            className={`rounded-full border px-3 py-1 ${status === (v || null) ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-border"}`}>{l}</Link>
        ))}
      </div>
      <Card className="overflow-x-auto">
        {rows.length === 0 ? (
          <EmptyState title="No leads yet" description="Share the quote page or add a lead who contacted you on WhatsApp." />
        ) : (
          <Table>
            <THead><tr><Th>Lead</Th><Th>Location</Th><Th>Needs</Th><Th>Bill / size</Th><Th>Source</Th><Th>Received</Th><Th>Status</Th></tr></THead>
            <tbody>
              {rows.map((r) => (
                <Tr key={r.id as string}>
                  <Td>
                    <div className="font-medium">{r.full_name as string}</div>
                    <a className="text-xs text-emerald-700 underline" href={`https://wa.me/${String(r.phone).replace(/\D/g, "").replace(/^0/, "92")}`} target="_blank" rel="noreferrer">{r.phone as string}</a>
                    {r.message ? <div className="mt-1 max-w-xs text-xs text-muted">{String(r.message).slice(0, 140)}</div> : null}
                  </Td>
                  <Td>{[r.area, r.city].filter(Boolean).join(", ") || "—"}<div className="text-xs text-muted">{humanize(r.property_type as string)}</div></Td>
                  <Td><Badge>{humanize(r.interest as string)}</Badge></Td>
                  <Td className="text-xs">{r.monthly_bill_pkr ? `PKR ${formatNumber(Number(r.monthly_bill_pkr))}/mo` : "—"}{r.system_size_kw ? <div>{String(r.system_size_kw)} kW</div> : null}</Td>
                  <Td><Badge>{humanize(r.channel as string)}</Badge></Td>
                  <Td className="text-xs">{formatDate(r.created_at as Date)}</Td>
                  <Td><LeadStatusSelect id={r.id as string} value={r.status as string} /></Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
