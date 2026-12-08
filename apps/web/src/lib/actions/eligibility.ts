"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser, withSystem } from "../db";
import { extractRequirements } from "../analysis/extract";
import { assessEligibility, parseMoneyMentions } from "../analysis/eligibility";
import { computeMatches } from "../matching/run";
import { tenderTexts } from "../tender-text";
import { audit } from "../audit";
import { actionContext, fail, type ActionResult } from "./context";

export async function runEligibility(tenderId: string): Promise<ActionResult> {
  try {
    const ctx = await actionContext("write");
    z.string().uuid().parse(tenderId);
    const result = await withUser(ctx.userId, async (tx) => {
      const [t] = await tx`select deadline_at, bidding_scope, country_code, industries from public.tenders where id = ${tenderId}`;
      if (!t) throw new Error("not found");
      const texts = (await tenderTexts(tx, ctx.orgId, tenderId))!;
      const ex = extractRequirements(texts);
      const [p] = await tx`select version, headquarters_country, field_provenance,
          case when field_provenance->'annual_turnover'->>'status' = 'confirmed' then public.convert_to_usd(annual_turnover, turnover_currency, current_date) end as turnover_usd,
          case when field_provenance->'max_bid_security'->>'status' = 'confirmed' then public.convert_to_usd(max_bid_security, bid_security_currency, current_date) end as bid_usd
        from public.company_profiles where organization_id = ${ctx.orgId}`;
      const certs = await tx`select name from public.company_certifications where organization_id = ${ctx.orgId} and status = 'confirmed' and (valid_until is null or valid_until >= current_date)`;
      const [{ refs }] = await tx`select count(*)::int as refs from public.company_project_references where organization_id = ${ctx.orgId} and status = 'confirmed' and capability_codes && ${t.industries ?? []}::text[]`;
      const presence = (await tx`select distinct country_code from public.company_project_references where organization_id = ${ctx.orgId} and status = 'confirmed' and country_code is not null`).map((r) => (r.country_code as string).trim());
      const currencies = [...new Set(ex.flatMap((e) => e.passages.flatMap((p) => parseMoneyMentions(p.text).map((m) => m.currency))))];
      const rates = new Map<string, number | null>();
      for (const c of currencies) {
        const [r] = await tx`select public.convert_to_usd(1, ${c}, current_date) as v`;
        rates.set(c, r.v);
      }
      const assessment = assessEligibility(ex, {
        turnoverUsd: p?.turnover_usd ?? null, maxBidSecurityUsd: p?.bid_usd ?? null, confirmedCertifications: certs.map((c) => c.name),
        confirmedReferencesInScope: refs, headquartersCountry: p?.headquarters_country?.trim() ?? null, localPresence: presence,
      }, { deadlinePassed: !!t.deadline_at && new Date(t.deadline_at) < new Date(), biddingScope: t.bidding_scope, countryCode: t.country_code?.trim() ?? null },
      (amount, cur) => { const r = rates.get(cur); return r === null || r === undefined ? null : amount * r; });
      const [row] = await tx`insert into public.eligibility_assessments (organization_id, tender_id, status, checks, gaps, method, profile_version, created_by)
        values (${ctx.orgId}, ${tenderId}, ${assessment.status}, ${tx.json(assessment.checks as never)}, ${assessment.gaps}, 'rules', ${p?.version ?? 0}, ${ctx.userId}) returning id`;
      return { id: row.id as string, status: assessment.status };
    });
    await withSystem((tx) => computeMatches(tx, ctx.orgId, { tenderIds: [tenderId] }));
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: "eligibility.assessed", entityType: "tender", entityId: tenderId, details: { status: result.status } });
    revalidatePath(`/tenders/${tenderId}`);
    return { ok: true, message: `Eligibility: ${result.status.replace(/_/g, " ")}`, id: result.id };
  } catch (e) {
    return fail(e);
  }
}
