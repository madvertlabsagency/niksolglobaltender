"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser, withSystem, type Tx } from "../db";
import { computeMatches } from "../matching/run";
import { audit } from "../audit";
import { actionContext, fail, type ActionResult } from "./context";

const FACT = z.enum(["confirmed", "claimed_unverified", "unknown", "not_available"]);

async function bump(tx: Tx, orgId: string) {
  await tx`update public.company_profiles set version = version + 1, updated_at = now() where organization_id = ${orgId}`;
}

/** Re-score this organization's opportunities so profile edits show up immediately. */
async function rescore(orgId: string) {
  await withSystem((tx) => computeMatches(tx, orgId, { all: true }));
  revalidatePath("/tools/company-profile");
  revalidatePath("/opportunities");
}

export async function toggleService(code: string, on: boolean): Promise<ActionResult> {
  try {
    const ctx = await actionContext("profile.edit");
    const c = z.string().regex(/^[a-z_]{2,40}$/).parse(code);
    await withUser(ctx.userId, async (tx) => {
      const [ind] = await tx`select code from public.industries where code = ${c}`;
      if (!ind) throw new Error("unknown service");
      if (on) await tx`insert into public.company_capabilities (organization_id, capability_code, role, status, source) values (${ctx.orgId}, ${c}, 'any', 'claimed_unverified', 'manual')
                       on conflict (organization_id, capability_code, role) do nothing`;
      else await tx`delete from public.company_capabilities where organization_id = ${ctx.orgId} and capability_code = ${c}`;
      await bump(tx, ctx.orgId);
    });
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: on ? "profile.service_added" : "profile.service_removed", entityType: "capability", entityId: c });
    await rescore(ctx.orgId);
    return { ok: true, message: on ? "Service added (unverified until confirmed)" : "Service removed" };
  } catch (e) {
    return fail(e);
  }
}

export async function setServiceStatus(code: string, status: string, evidence: string, maxCapacityMw?: number | null): Promise<ActionResult> {
  try {
    const ctx = await actionContext("profile.edit");
    const st = FACT.parse(status);
    const ev = z.string().trim().max(2000).parse(evidence);
    if (st === "confirmed" && ev.length < 5) return { ok: false, error: "Add evidence (a project, document or reference) before confirming a capability." };
    await withUser(ctx.userId, async (tx) => {
      await tx`update public.company_capabilities set status = ${st}, evidence = ${ev || null}, max_capacity_mw = ${maxCapacityMw ?? null},
        confirmed_by = ${st === "confirmed" ? ctx.userId : null}, confirmed_at = ${st === "confirmed" ? new Date() : null}, updated_at = now()
        where organization_id = ${ctx.orgId} and capability_code = ${z.string().parse(code)}`;
      await bump(tx, ctx.orgId);
    });
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: "profile.service_status", entityType: "capability", entityId: code, details: { status: st } });
    await rescore(ctx.orgId);
    return { ok: true, message: `Marked ${st.replace(/_/g, " ")}` };
  } catch (e) {
    return fail(e);
  }
}

const num = z.preprocess((v) => (v === "" || v === null || v === undefined ? null : Number(String(v).replace(/[, ]/g, ""))), z.number().nonnegative().nullable());
const str = (max: number) => z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable());
const cur = z.preprocess((v) => (v === "" ? null : String(v).toUpperCase()), z.string().regex(/^[A-Z]{3}$/).nullable());

const profileSchema = z.object({
  legal_name: str(200), trading_name: str(200), website: z.preprocess((v) => (v === "" ? null : v), z.string().url().max(300).nullable()),
  headquarters_country: z.preprocess((v) => (v === "" ? null : v), z.string().regex(/^[A-Z]{2}$/).nullable()), headquarters_city: str(120),
  year_established: z.preprocess((v) => (v === "" ? null : Number(v)), z.number().int().min(1800).max(2100).nullable()),
  employee_count: num, engineering_staff_count: num, description: str(5000), installed_solar_capacity_mw: num, largest_project_mw: num,
  annual_turnover: num, turnover_currency: cur, turnover_year: z.preprocess((v) => (v === "" ? null : Number(v)), z.number().int().min(1990).max(2100).nullable()),
  max_bid_security: num, bid_security_currency: cur, preferred_project_min: num, preferred_project_max: num, preferred_project_currency: cur,
  target_countries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(250), geographic_experience: z.array(z.string().regex(/^[A-Z]{2}$/)).max(250),
  existing_partnerships: str(4000), equipment_supply_notes: str(4000),
  utility_scale_experience: FACT, commercial_experience: FACT, industrial_experience: FACT, shariah_screening_enabled: z.boolean(),
  provenance: z.record(z.string(), FACT),
});

export async function saveProfile(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await actionContext("profile.edit");
    const d = profileSchema.parse(input);
    const { provenance, ...fields } = d;
    await withUser(ctx.userId, async (tx) => {
      const [cur] = await tx`select field_provenance from public.company_profiles where organization_id = ${ctx.orgId}`;
      const prev = (cur?.field_provenance ?? {}) as Record<string, { status: string }>;
      const prov: Record<string, unknown> = { ...prev };
      for (const [k, st] of Object.entries(provenance)) {
        if (!(k in fields)) continue;
        const v = (fields as Record<string, unknown>)[k];
        const empty = v === null || (Array.isArray(v) && !v.length);
        const status = empty ? "unknown" : st;
        if (prev[k]?.status !== status) prov[k] = { status, by: ctx.userId, at: new Date().toISOString(), source: "manual" };
      }
      const filled = Object.values(fields).filter((v) => v !== null && !(Array.isArray(v) && !v.length) && v !== "unknown").length;
      await tx`
        insert into public.company_profiles (organization_id) values (${ctx.orgId}) on conflict (organization_id) do nothing`;
      await tx`update public.company_profiles set ${tx(fields as Record<string, unknown>, ...Object.keys(fields))},
        field_provenance = ${tx.json(prov as never)}, completeness = ${Math.round((filled / Object.keys(fields).length) * 100)}, version = version + 1, updated_at = now()
        where organization_id = ${ctx.orgId}`;
    });
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: "profile.updated", entityType: "company_profile" });
    await rescore(ctx.orgId);
    return { ok: true, message: "Profile saved and opportunities re-scored" };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: "Check the highlighted values: " + e.issues.map((i) => i.path.join(".")).join(", ") };
    return fail(e);
  }
}

export async function addExclusion(input: { type: string; value: string; reason?: string; isShariah?: boolean }): Promise<ActionResult> {
  try {
    const ctx = await actionContext("profile.edit");
    const d = z.object({ type: z.enum(["keyword", "industry", "country", "funding_organization", "financing_structure", "procuring_entity"]), value: z.string().trim().min(2).max(120), reason: z.string().max(500).optional(), isShariah: z.boolean().optional() }).parse(input);
    await withUser(ctx.userId, async (tx) => {
      await tx`insert into public.company_exclusions (organization_id, exclusion_type, value, reason, is_shariah, created_by)
        values (${ctx.orgId}, ${d.type}, ${d.value}, ${d.reason ?? null}, ${d.isShariah ?? false}, ${ctx.userId}) on conflict (organization_id, exclusion_type, value) do nothing`;
      await bump(tx, ctx.orgId);
    });
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: "profile.exclusion_added", details: d });
    await rescore(ctx.orgId);
    return { ok: true, message: "Exclusion added — matching opportunities are now excluded" };
  } catch (e) {
    return fail(e);
  }
}

export async function removeExclusion(id: string): Promise<ActionResult> {
  try {
    const ctx = await actionContext("profile.edit");
    await withUser(ctx.userId, async (tx) => { await tx`delete from public.company_exclusions where id = ${z.string().uuid().parse(id)} and organization_id = ${ctx.orgId}`; await bump(tx, ctx.orgId); });
    await rescore(ctx.orgId);
    return { ok: true, message: "Exclusion removed" };
  } catch (e) {
    return fail(e);
  }
}

const refSchema = z.object({
  project_name: z.string().trim().min(2).max(300), client_name: str(200), country_code: z.preprocess((v) => (v === "" ? null : v), z.string().regex(/^[A-Z]{2}$/).nullable()),
  year_completed: z.preprocess((v) => (v === "" ? null : Number(v)), z.number().int().min(1980).max(2100).nullable()), capacity_mw: num, contract_value: num, currency: cur,
  role: z.enum(["epc", "subcontractor", "supplier", "consultant", "jv_partner", "om_provider"]), segment: z.enum(["utility_scale", "commercial", "industrial", "residential", "off_grid", "other"]),
  capability_codes: z.array(z.string().regex(/^[a-z_]+$/)).max(20), description: str(3000), status: FACT,
});

export async function addReference(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await actionContext("profile.edit");
    const d = refSchema.parse(input);
    await withUser(ctx.userId, async (tx) => {
      await tx`insert into public.company_project_references ${tx({ ...d, organization_id: ctx.orgId } as Record<string, unknown>)}`;
      await bump(tx, ctx.orgId);
    });
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: "profile.reference_added", details: { project: d.project_name, status: d.status } });
    await rescore(ctx.orgId);
    return { ok: true, message: "Project reference added" };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: "Check: " + e.issues.map((i) => i.path.join(".")).join(", ") };
    return fail(e);
  }
}

export async function removeReference(id: string): Promise<ActionResult> {
  try {
    const ctx = await actionContext("profile.edit");
    await withUser(ctx.userId, async (tx) => { await tx`delete from public.company_project_references where id = ${z.string().uuid().parse(id)} and organization_id = ${ctx.orgId}`; await bump(tx, ctx.orgId); });
    await rescore(ctx.orgId);
    return { ok: true, message: "Removed" };
  } catch (e) {
    return fail(e);
  }
}

export async function addCertification(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await actionContext("profile.edit");
    const d = z.object({
      name: z.string().trim().min(2).max(200), certification_type: z.enum(["certification", "registration", "license", "prequalification", "membership"]),
      issuing_body: str(200), reference_number: str(120), country_code: z.preprocess((v) => (v === "" ? null : v), z.string().regex(/^[A-Z]{2}$/).nullable()),
      valid_until: z.preprocess((v) => (v === "" ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()), status: FACT,
    }).parse(input);
    await withUser(ctx.userId, async (tx) => {
      await tx`insert into public.company_certifications ${tx({ ...d, organization_id: ctx.orgId } as Record<string, unknown>)}`;
      await bump(tx, ctx.orgId);
    });
    await rescore(ctx.orgId);
    return { ok: true, message: "Certification added" };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: "Check: " + e.issues.map((i) => i.path.join(".")).join(", ") };
    return fail(e);
  }
}

export async function removeCertification(id: string): Promise<ActionResult> {
  try {
    const ctx = await actionContext("profile.edit");
    await withUser(ctx.userId, async (tx) => { await tx`delete from public.company_certifications where id = ${z.string().uuid().parse(id)} and organization_id = ${ctx.orgId}`; await bump(tx, ctx.orgId); });
    await rescore(ctx.orgId);
    return { ok: true, message: "Removed" };
  } catch (e) {
    return fail(e);
  }
}

const StrategyInput = z.object({
  home_direct: z.boolean(), foreign_prime_requires_jv: z.boolean(), subcontracting_open: z.boolean(), supply_open: z.boolean(),
  notes: z.string().trim().max(1000).optional().default(""),
});

/** The company's route-to-market policy. A business decision, so no evidence is required. */
export async function saveBiddingStrategy(input: z.input<typeof StrategyInput>): Promise<ActionResult> {
  try {
    const ctx = await actionContext("profile.edit");
    const s = StrategyInput.parse(input);
    await withUser(ctx.userId, async (tx) => {
      await tx`update public.company_profiles set bidding_strategy = ${{ ...s, updated_by: ctx.userId, updated_at: new Date().toISOString() } as never}
               where organization_id = ${ctx.orgId}`;
      await bump(tx, ctx.orgId);
    });
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: "profile.bidding_strategy", entityType: "company_profile", details: s });
    await rescore(ctx.orgId);
    return { ok: true, message: "Bidding strategy saved. Routes re-scored." };
  } catch (e) {
    return fail(e);
  }
}
