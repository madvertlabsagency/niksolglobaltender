import { NextResponse } from "next/server";
import { getContext } from "@/lib/auth/session";
import { withUser } from "@/lib/db";
import { searchTenders, type TenderFilters } from "@/lib/queries/tenders";
import { toCsv } from "@/lib/csv";
import { audit } from "@/lib/audit";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const ctx = await getContext();
  if (!ctx?.org) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const f = Object.fromEntries(new URL(req.url).searchParams) as TenderFilters;
  const { rows } = await withUser(ctx.user.id, (tx) => searchTenders(tx, ctx.org!.organization_id, { ...f, page: "1" }, { limit: 5000 }));
  const csv = toCsv(
    ["Title", "Reference", "Country", "Notice type", "Status", "Published", "Deadline (UTC)", "Estimated value", "Currency", "Buyer", "Funder", "Source", "Official URL", "NIKSOL match score", "Best route", "Eligibility", "Internal link"],
    rows.map((r) => [r.title, r.reference_number, r.country_name ?? r.country_code, r.notice_kind, r.status, r.published_at, r.deadline_at, r.estimated_value, r.currency,
      r.buyer_name, r.funder_name, r.source_name, r.source_url, r.total_score, r.best_route, r.eligibility_status, `${new URL(req.url).origin}/tenders/${r.id}`]),
  );
  await audit({ orgId: ctx.org.organization_id, actorId: ctx.user.id, action: "export.tenders", details: { rows: rows.length } });
  return new NextResponse(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="niksol-tenders-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" },
  });
}
