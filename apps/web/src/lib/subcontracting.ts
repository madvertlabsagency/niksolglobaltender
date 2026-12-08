import "server-only";
import type { Tx } from "./db";

/**
 * Rule-based subcontracting component inference. Everything produced here is
 * labelled "rule_inferred": it is a POTENTIAL opportunity derived from the
 * awarded scope text. It never claims the contractor is hiring subcontractors.
 */
export const SUBCONTRACT_CATEGORIES: { key: string; label: string; capability: string; pattern: RegExp }[] = [
  { key: "solar_design", label: "Solar system design", capability: "pv_systems", pattern: /\b(solar|photovoltaic|pv)\b.*\b(design|engineering)\b|\bdesign\b.*\b(solar|pv)\b/i },
  { key: "engineering_consultancy", label: "Engineering consultancy", capability: "engineering_consultancy", pattern: /\b(consultan|supervision|owner'?s engineer|feasibility|technical assistance)/i },
  { key: "electrical_installation", label: "Electrical installation", capability: "electrical_engineering", pattern: /\b(electrical (installation|works)|wiring|cabling|installation of (solar|pv|electrical))/i },
  { key: "pv_module_supply", label: "PV module supply", capability: "pv_module_supply", pattern: /\b(pv|solar) (modules?|panels?)\b|\bphotovoltaic modules?\b/i },
  { key: "inverter_supply", label: "Inverter supply", capability: "inverter_supply", pattern: /\binverters?\b/i },
  { key: "electrical_equipment_supply", label: "Electrical equipment supply", capability: "electrical_equipment_supply", pattern: /\b(transformers?|switchgear|cables?|meters?|batter(y|ies)|equipment supply|supply of (electrical|equipment))/i },
  { key: "civil_works", label: "Civil works", capability: "civil_works", pattern: /\b(civil works?|foundations?|construction of|earthworks|building works)/i },
  { key: "mechanical_works", label: "Mechanical works", capability: "mep_works", pattern: /\b(mechanical|mounting structures?|trackers?|pumps?)\b/i },
  { key: "commissioning", label: "Commissioning", capability: "commissioning_testing", pattern: /\bcommissioning\b/i },
  { key: "testing", label: "Testing", capability: "commissioning_testing", pattern: /\b(testing|inspection)\b/i },
  { key: "technical_manpower", label: "Technical manpower", capability: "technical_manpower", pattern: /\b(technicians?|manpower|staffing|labour)\b/i },
  { key: "project_management", label: "Project management", capability: "project_management", pattern: /\b(project management|construction management|pmc|pmu support)\b/i },
  { key: "om", label: "Operations and maintenance", capability: "om", pattern: /\b(o&m|operation(s)? and maintenance|maintenance)\b/i },
  { key: "remote_engineering", label: "Remote engineering support", capability: "engineering_consultancy", pattern: /\b(monitoring|scada|remote)\b/i },
];

const INDUSTRY_TO_CATEGORY: Record<string, string> = {
  pv_module_supply: "pv_module_supply", inverter_supply: "inverter_supply", electrical_equipment_supply: "electrical_equipment_supply",
  civil_works: "civil_works", commissioning_testing: "commissioning", technical_manpower: "technical_manpower", project_management: "project_management",
  om: "om", engineering_consultancy: "engineering_consultancy", electrical_engineering: "electrical_installation", mep_works: "mechanical_works",
  pv_systems: "solar_design", bess: "electrical_equipment_supply",
};

export function inferComponents(text: string, industries: string[]) {
  const found = new Map<string, { key: string; label: string; capability: string; basis: string }>();
  for (const c of SUBCONTRACT_CATEGORIES) {
    const m = text.match(c.pattern);
    if (m) found.set(c.key, { key: c.key, label: c.label, capability: c.capability, basis: `Award scope text mentions “${m[0].trim().slice(0, 60)}”` });
  }
  for (const i of industries) {
    const k = INDUSTRY_TO_CATEGORY[i];
    const c = SUBCONTRACT_CATEGORIES.find((x) => x.key === k);
    if (c && !found.has(c.key)) found.set(c.key, { key: c.key, label: c.label, capability: c.capability, basis: `Award classified as ${i.replace(/_/g, " ")}` });
  }
  return [...found.values()];
}

export async function generateSubcontractingForAwards(tx: Tx, orgId: string, awardIds: string[] | "all"): Promise<number> {
  const caps = new Map((await tx`select capability_code, status::text from public.company_capabilities where organization_id = ${orgId}`).map((r) => [r.capability_code as string, r.status as string]));
  const awards = await tx`
    select a.id, a.title, a.description, coalesce(a.industries, '{}') as industries, a.award_date, a.country_code, a.relevance_score, a.amount, a.currency,
      coalesce((a.classification->>'solar')::boolean, false) as solar, m.subcontract_score
    from public.contract_awards a
    left join public.opportunity_matches m on m.award_id = a.id and m.organization_id = ${orgId}
    where a.duplicate_of is null and a.is_demo = false and a.relevance_score >= 40
      and (a.award_date is null or a.award_date > current_date - 540)
      and (${awardIds === "all"} or a.id = any(${awardIds === "all" ? [] : awardIds}::uuid[]))`;
  let n = 0;
  for (const a of awards) {
    const suppliers = await tx`select distinct contractor_id from public.contract_award_suppliers where award_id = ${a.id} and contractor_id is not null`;
    if (!suppliers.length) continue;
    const comps = inferComponents(`${a.title ?? ""} ${a.description ?? ""}`, a.industries).map((c) => ({ ...c, niksol_capability: caps.get(c.capability) ?? "unknown" }));
    if (!comps.length) continue;
    const verifiedOverlap = comps.filter((c) => c.niksol_capability === "confirmed").length;
    const days = a.award_date ? (Date.now() - new Date(a.award_date).getTime()) / 86400000 : null;
    const timing = days === null ? "Award date not published; confirm the delivery stage with the contractor."
      : days <= 90 ? "Recently awarded: contractors typically engage partners and suppliers in the early delivery phase."
      : days <= 365 ? "Delivery likely under way; some packages may already be placed."
      : "Award is over a year old; many packages are likely placed. Lower priority.";
    const approach = verifiedOverlap
      ? `Introduce NIKSOL's confirmed ${comps.filter((c) => c.niksol_capability === "confirmed").map((c) => c.label.toLowerCase()).join(", ")} capability to the contractor's procurement or project team through official channels.`
      : "NIKSOL has no confirmed capability for these components yet. Confirm capabilities in the company profile before outreach.";
    const fit = a.subcontract_score ?? null;
    for (const s of suppliers) {
      const r = await tx`
        insert into public.subcontracting_opportunities (organization_id, award_id, contractor_id, evidence_level, status, fit_score, components, timing_assessment,
          commercial_relevance, recommended_approach, evidence, generated_by)
        values (${orgId}, ${a.id}, ${s.contractor_id}, 'rule_inferred', 'potential', ${fit}, ${tx.json(comps)}, ${timing},
          ${a.solar ? "Solar scope in the awarded contract." : "Energy/infrastructure scope; check solar relevance."},
          ${approach}, ${tx.json([{ type: "award_record", award_id: a.id, note: "Components inferred from the official award description; not confirmation that the contractor is subcontracting." }])}, 'rules')
        on conflict (organization_id, award_id, contractor_id) do update set
          components = excluded.components, fit_score = excluded.fit_score, timing_assessment = excluded.timing_assessment,
          recommended_approach = excluded.recommended_approach, updated_at = now()
        where public.subcontracting_opportunities.generated_by = 'rules' and public.subcontracting_opportunities.status = 'potential'
        returning (xmax = 0) as inserted`;
      if (r[0]?.inserted) n++;
    }
  }
  return n;
}
