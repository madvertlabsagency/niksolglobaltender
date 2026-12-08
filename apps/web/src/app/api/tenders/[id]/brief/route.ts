import { NextResponse } from "next/server";
import { getContext } from "@/lib/auth/session";
import { withUser } from "@/lib/db";
import { EFFECTIVE_STATUS } from "@/lib/queries/tenders";
import { extractRequirements } from "@/lib/analysis/extract";
import { tenderTexts } from "@/lib/tender-text";
import { buildBrief, type Row } from "@/lib/pdf/brief";
import { stageLabel } from "@/lib/applications";
import { audit } from "@/lib/audit";
import { formatDate, formatMoney, humanize, isUuid } from "@/lib/utils";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  if (!ctx?.org) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!isUuid(id)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const orgId = ctx.org.organization_id;
  const d = await withUser(ctx.user.id, async (tx) => {
    const [t] = await tx`select t.*, ${tx.unsafe(EFFECTIVE_STATUS())}::text as status, c.name as country_name, s.name as source_name, s.attribution_text,
        pe.name as buyer, fo.name as funder
      from public.tenders t join public.procurement_sources s on s.id = t.source_id left join public.countries c on c.code = t.country_code
      left join public.procuring_entities pe on pe.id = t.procuring_entity_id left join public.funding_organizations fo on fo.id = t.funding_organization_id where t.id = ${id}`;
    if (!t) return null;
    const [m] = await tx`select total_score, best_route, eligibility_status, recommended_action, strengths, risks, missing_information, disqualified from public.opportunity_matches where organization_id = ${orgId} and tender_id = ${id}`;
    const [a] = await tx`select status from public.tender_applications where organization_id = ${orgId} and tender_id = ${id}`;
    return { t, m, a, texts: (await tenderTexts(tx, orgId, id)) ?? [] };
  });
  if (!d) return NextResponse.json({ error: "not found" }, { status: 404 });
  const { t, m } = d;
  const ex = extractRequirements(d.texts, 2).filter((e) => e.passages.length);
  const origin = new URL(req.url).origin;
  const c = (t.contact ?? {}) as Record<string, unknown>;
  const cs = (k: string) => (typeof c[k] === "string" && (c[k] as string).trim() ? (c[k] as string).trim() : null);
  const email = cs("email");
  const contactRows: Row[] = [
    ["Name", cs("name") ?? ""], ["Organization", cs("organization") ?? ""], ["Phone", cs("phone_no") ?? cs("phone") ?? ""],
    ["Email", email ?? "", email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? `mailto:${email}` : null], ["Address", cs("address") ?? ""],
  ].filter((r) => r[1]) as Row[];
  const bytes = await buildBrief({
    title: t.title,
    subtitle: `${t.country_name ?? "Country unknown"} · ${humanize(t.notice_kind)} · Ref ${t.reference_number ?? "not published"}`,
    badge: `${humanize(t.status)}${d.a ? ` · Pipeline: ${stageLabel(d.a.status)}` : ""}`,
    sections: [
      { heading: "Key facts", rows: [
        ["Procuring authority", t.buyer ?? "Not stated"], ["Funding organization", t.funder ?? "Not stated"],
        ["Published", formatDate(t.published_at, { time: true })], ["Submission deadline", t.deadline_at ? `${formatDate(t.deadline_at, { time: true })}${t.deadline_raw ? ` (source: ${t.deadline_raw})` : ""}` : "Not published"],
        ["Procurement method", t.procurement_method ?? "Not stated"], ["Estimated value", t.estimated_value !== null ? formatMoney(t.estimated_value, t.currency, false) : "Not disclosed"],
        ["Official source", t.source_url ?? "Not published", t.source_url], ["Collected", `${formatDate(t.first_seen_at, { time: true })} from ${t.source_name}`],
      ] as Row[] },
      ...(contactRows.length ? [{ heading: "Official procurement contact (as published by the buyer)", rows: contactRows }] : []),
      ...(m ? [{ heading: "NIKSOL match (decision support, not a probability of winning)", rows: [
        ["Match score", m.disqualified ? "Excluded by company rules" : `${Math.round(m.total_score)}/100`], ["Best route", humanize(m.best_route)],
        ["Eligibility", humanize(m.eligibility_status)], ["Recommended action", m.recommended_action ?? "-"],
        ["Strengths", (m.strengths ?? []).join("; ") || "None identified"], ["Risks", (m.risks ?? []).join("; ") || "None identified"],
        ["Missing information", (m.missing_information ?? []).join("; ") || "-"],
      ] as Row[] }] : []),
      { heading: "Requirements quoted from the source", quotes: ex.flatMap((e) => e.passages.map((p) => ({ label: e.label, text: p.text, source: `${p.source}${p.page ? `, page ${p.page}` : ""}` }))),
        paragraphs: ex.length ? [] : ["No requirement passages were found in the available text. Obtain the bidding documents from the official source."] },
      { heading: "Notice text", paragraphs: [(t.description ?? "No description published.").slice(0, 6000)] },
    ],
    sourceUrl: t.source_url, sourceName: t.source_name, platformUrl: `${origin}/tenders/${id}`,
    footer: `${t.attribution_text ?? t.source_name} · Generated ${new Date().toISOString().slice(0, 16)}Z by NIKSOL INTELLIGENCE · ${origin}/tenders/${id}`,
  });
  await audit({ orgId, actorId: ctx.user.id, action: "export.tender_brief", entityType: "tender", entityId: id });
  const name = `NIKSOL-tender-${(t.reference_number ?? id.slice(0, 8)).replace(/[^\w.-]+/g, "_").slice(0, 60)}.pdf`;
  return new NextResponse(Buffer.from(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}
