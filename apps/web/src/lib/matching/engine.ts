/**
 * Explainable opportunity matching. Pure functions: no I/O, fully unit-tested.
 *
 * Scores express FIT against NIKSOL's verified profile. They are not a
 * probability of winning. Unknown profile facts never earn credit, and missing
 * eligibility evidence yields "unknown", never "eligible".
 */
export const ENGINE_VERSION = "match-v3";

export type Weights = { technical: number; eligibility: number; commercial: number; geographic: number; experience: number; timing: number };
export const DEFAULT_WEIGHTS: Weights = { technical: 30, eligibility: 25, commercial: 15, geographic: 10, experience: 10, timing: 10 };

export type FactStatus = "confirmed" | "claimed_unverified" | "unknown" | "not_available";

/** The company's own route-to-market policy (a business decision, not a verifiable fact). */
export type Strategy = {
  homeDirect: boolean;             // bid directly, alone, in the headquarters country
  foreignPrimeRequiresJv: boolean; // abroad, a prime-contractor bid needs a JV partner
  subcontractingOpen: boolean;     // will work as subcontractor to the winning prime
  supplyOpen: boolean;             // will bid supply-only packages
};
export const DEFAULT_STRATEGY: Strategy = { homeDirect: false, foreignPrimeRequiresJv: false, subcontractingOpen: true, supplyOpen: true };

export type Profile = {
  version: number;
  strategy?: Strategy;
  headquartersCountry: string | null;
  targetCountries: string[];
  geographicExperience: string[];
  preferredMinUsd: number | null;
  preferredMaxUsd: number | null;
  maxBidSecurityUsd: number | null;
  annualTurnoverUsd: number | null;
  capabilities: { code: string; status: FactStatus; maxCapacityMw?: number | null }[];
  references: { capabilityCodes: string[]; countryCode: string | null; status: FactStatus; yearCompleted: number | null }[];
  certificationsConfirmed: number;
  exclusions: { type: string; value: string; reason?: string | null; isShariah?: boolean }[];
};

export type Subject = {
  kind: "tender" | "award";
  id: string;
  title: string;
  description: string | null;
  industries: string[];
  relevance: number | null;
  solar: boolean;
  countryCode: string | null;
  countryTier: number | null;
  countryEnabled: boolean;
  valueUsd: number | null;
  valueDisclosed: boolean;
  status: string;            // effective status for tenders; award status for awards
  noticeKind: string | null;
  deadlineAt: Date | null;
  publishedAt: Date | null;
  awardDate: Date | null;
  biddingScope: string | null; // international / national / unknown
  fundingCode: string | null;
  buyerName?: string | null;
  procurementMethod: string | null;
  supplierCountries: string[];  // awards
  supplierCount: number;        // awards
  eligibility: { status: "eligible" | "likely_eligible" | "not_eligible" | "needs_review" | "unknown"; gaps: string[] } | null;
};

export type Component = { key: keyof Weights; label: string; score: number; weight: number; evidence: string[]; missing: string[] };

export type MatchResult = {
  total: number;
  routes: { direct_bid: number | null; subcontract: number | null; jv: number | null; supply: number | null };
  bestRoute: "direct_bid" | "subcontract" | "jv" | "supply" | "monitor";
  components: Component[];
  strengths: string[];
  risks: string[];
  missing: string[];
  eligibilityStatus: "eligible" | "likely_eligible" | "not_eligible" | "needs_review" | "unknown";
  disqualified: boolean;
  disqualificationReasons: string[];
  recommendedAction: string;
  weights: Weights;
};

const SUPPLY_CODES = new Set(["pv_module_supply", "inverter_supply", "electrical_equipment_supply", "solar_street_lighting", "solar_water_pumping", "bess"]);
const CONSULTANCY_CODES = new Set(["engineering_consultancy", "feasibility_studies", "project_management"]);
const SUBCONTRACT_CODES = new Set([
  "pv_systems", "electrical_engineering", "engineering_consultancy", "project_management", "mep_works", "om", "electrical_equipment_supply",
  "civil_works", "commissioning_testing", "technical_manpower", "pv_module_supply", "inverter_supply", "substations", "bess", "solar_street_lighting", "solar_water_pumping",
]);
const CORE_SOLAR = new Set(["solar_epc", "utility_solar", "commercial_solar", "industrial_solar", "rooftop_solar", "pv_systems", "hybrid_renewable", "mini_grid", "microgrid"]);

const clamp = (n: number) => Math.max(0, Math.min(100, n));
const round = (n: number) => Math.round(n * 10) / 10;

export function normalizeWeights(w: Partial<Weights> | null | undefined): Weights {
  const merged = { ...DEFAULT_WEIGHTS, ...(w ?? {}) };
  const keys = Object.keys(DEFAULT_WEIGHTS) as (keyof Weights)[];
  for (const k of keys) if (!Number.isFinite(merged[k]) || merged[k] < 0) merged[k] = 0;
  const sum = keys.reduce((s, k) => s + merged[k], 0);
  if (sum <= 0) return { ...DEFAULT_WEIGHTS };
  const out = {} as Weights;
  for (const k of keys) out[k] = (merged[k] / sum) * 100;
  return out;
}

function capabilityCredit(status: FactStatus) {
  return status === "confirmed" ? 1 : status === "claimed_unverified" ? 0.5 : 0;
}

function textOf(s: Subject) {
  return `${s.title} ${s.description ?? ""}`.toLowerCase();
}

export function checkExclusions(s: Subject, p: Profile): string[] {
  const reasons: string[] = [];
  const text = textOf(s);
  for (const ex of p.exclusions) {
    const v = ex.value.trim().toLowerCase();
    if (!v) continue;
    const label = ex.isShariah ? "Shariah exclusion" : "Company exclusion";
    const why = ex.reason ? ` — ${ex.reason}` : "";
    if (ex.type === "country" && s.countryCode?.toLowerCase() === v) reasons.push(`${label}: country ${ex.value}${why}`);
    else if (ex.type === "industry" && s.industries.map((i) => i.toLowerCase()).includes(v)) reasons.push(`${label}: category ${ex.value}${why}`);
    else if (ex.type === "funding_organization" && s.fundingCode?.toLowerCase() === v) reasons.push(`${label}: funding organization ${ex.value}${why}`);
    else if (ex.type === "procuring_entity" && s.buyerName && s.buyerName.toLowerCase().includes(v)) reasons.push(`${label}: procuring entity ${ex.value}${why}`);
    else if ((ex.type === "keyword" || ex.type === "financing_structure") && new RegExp(`\\b${v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text))
      reasons.push(`${label}: notice mentions “${ex.value}”${why}`);
  }
  return reasons;
}

function technical(s: Subject, p: Profile): Component {
  const evidence: string[] = [];
  const missing: string[] = [];
  const rel = s.relevance ?? 0;
  evidence.push(`Domain relevance ${Math.round(rel)}/100 from the source text (keyword classifier)` + (s.industries.length ? `: ${s.industries.slice(0, 5).join(", ")}` : ""));
  const caps = new Map(p.capabilities.map((c) => [c.code, c]));
  const verified = s.industries.filter((i) => (caps.get(i)?.status ?? "unknown") === "confirmed");
  const claimed = s.industries.filter((i) => caps.get(i)?.status === "claimed_unverified");
  let coverage = 0;
  if (s.industries.length) {
    coverage = (s.industries.reduce((sum, i) => sum + capabilityCredit(caps.get(i)?.status ?? "unknown"), 0) / s.industries.length) * 100;
  }
  if (verified.length) evidence.push(`Confirmed NIKSOL capabilities cover: ${verified.join(", ")}`);
  if (claimed.length) evidence.push(`Unverified capability claims (half credit): ${claimed.join(", ")}`);
  if (!p.capabilities.some((c) => c.status === "confirmed")) missing.push("No confirmed capabilities in the company profile");
  // Relevance alone caps technical fit at 50; capability coverage supplies the rest.
  const score = clamp(rel * 0.5 + coverage * 0.5);
  return { key: "technical", label: "Technical relevance", score: round(score), weight: 0, evidence, missing };
}

function eligibility(s: Subject): Component & { status: MatchResult["eligibilityStatus"] } {
  const e = s.eligibility;
  if (!e || e.status === "unknown") {
    return { key: "eligibility", label: "Verified eligibility", score: 0, weight: 0, evidence: [], missing: ["Eligibility has not been assessed against the tender requirements"], status: "unknown" };
  }
  const map = { eligible: 100, likely_eligible: 50, needs_review: 20, not_eligible: 0 } as const;
  return {
    key: "eligibility", label: "Verified eligibility", score: map[e.status], weight: 0,
    evidence: [`Latest eligibility assessment: ${e.status.replace(/_/g, " ")}`], missing: e.gaps.slice(0, 6), status: e.status,
  };
}

function commercial(s: Subject, p: Profile): Component {
  const evidence: string[] = [];
  const missing: string[] = [];
  if (s.valueUsd === null) {
    missing.push(s.valueDisclosed ? "Value disclosed but no documented exchange rate to compare it" : "Contract value not disclosed by the source");
    return { key: "commercial", label: "Commercial suitability", score: 40, weight: 0, evidence, missing };
  }
  if (p.preferredMinUsd === null && p.preferredMaxUsd === null) {
    missing.push("Preferred project size range not set in the company profile");
    return { key: "commercial", label: "Commercial suitability", score: 50, weight: 0, evidence: [`Value ≈ USD ${Math.round(s.valueUsd).toLocaleString("en-US")}`], missing };
  }
  const lo = p.preferredMinUsd ?? 0;
  const hi = p.preferredMaxUsd ?? Number.POSITIVE_INFINITY;
  let score: number;
  if (s.valueUsd >= lo && s.valueUsd <= hi) {
    score = 100;
    evidence.push("Value is inside the preferred project size range");
  } else if (s.valueUsd > hi) {
    const ratio = s.valueUsd / hi;
    score = clamp(100 - Math.log2(ratio) * 25);
    evidence.push(`Value is ${ratio.toFixed(1)}× the preferred maximum — consider JV or subcontracting`);
  } else {
    const ratio = lo / Math.max(1, s.valueUsd);
    score = clamp(100 - Math.log2(ratio) * 30);
    evidence.push("Value is below the preferred minimum");
  }
  return { key: "commercial", label: "Commercial suitability", score: round(score), weight: 0, evidence, missing };
}

function geographic(s: Subject, p: Profile): Component {
  const evidence: string[] = [];
  const missing: string[] = [];
  const cc = s.countryCode;
  if (!cc) return { key: "geographic", label: "Geographic suitability", score: 20, weight: 0, evidence, missing: ["Country not identified in the source record"] };
  let score = 20;
  if (p.targetCountries.includes(cc)) { score = 100; evidence.push(`${cc} is a NIKSOL target market`); }
  else if (s.countryTier === 1) { score = 80; evidence.push(`${cc} is a tier-1 priority country`); }
  else if (s.countryTier === 2) { score = 60; evidence.push(`${cc} is a tier-2 priority country`); }
  else if (s.countryEnabled) { score = 40; evidence.push(`${cc} is in the monitored country list`); }
  if (p.geographicExperience.includes(cc) || p.headquartersCountry === cc) { score = Math.max(score, 90); evidence.push(`NIKSOL has recorded delivery experience in ${cc}`); }
  if (!p.targetCountries.length) missing.push("Target markets not set in the company profile");
  return { key: "geographic", label: "Geographic suitability", score, weight: 0, evidence, missing };
}

function experience(s: Subject, p: Profile): Component {
  const refs = p.references.filter((r) => r.status === "confirmed");
  if (!refs.length) return { key: "experience", label: "Experience alignment", score: 0, weight: 0, evidence: [], missing: ["No confirmed project references in the company profile"] };
  const related = refs.filter((r) => r.capabilityCodes.some((c) => s.industries.includes(c)));
  const sameCountry = related.filter((r) => r.countryCode && r.countryCode === s.countryCode);
  const score = clamp(related.length * 25 + sameCountry.length * 15);
  const evidence = related.length ? [`${related.length} confirmed reference project(s) in matching categories` + (sameCountry.length ? `, ${sameCountry.length} in the same country` : "")] : [];
  return { key: "experience", label: "Experience alignment", score, weight: 0, evidence, missing: related.length ? [] : ["No confirmed references in these categories"] };
}

function timing(s: Subject, now: Date): Component {
  if (s.kind === "award") {
    const d = s.awardDate;
    if (!d) return { key: "timing", label: "Timing and readiness", score: 40, weight: 0, evidence: [], missing: ["Award date not published"] };
    const days = (now.getTime() - d.getTime()) / 86400000;
    const score = days < 0 ? 60 : days <= 90 ? 100 : days <= 365 ? 60 : 20;
    return { key: "timing", label: "Timing and readiness", score, weight: 0, evidence: [`Awarded ${Math.max(0, Math.round(days))} days ago — ${days <= 90 ? "early in delivery, when partners are typically engaged" : days <= 365 ? "delivery under way" : "likely well into delivery"}`], missing: [] };
  }
  if (!s.deadlineAt) {
    const kindUpcoming = s.noticeKind === "general_procurement_notice" || s.noticeKind === "procurement_plan";
    return { key: "timing", label: "Timing and readiness", score: kindUpcoming ? 70 : 40, weight: 0, evidence: kindUpcoming ? ["Early-stage notice: time to prepare before the formal invitation"] : [], missing: kindUpcoming ? [] : ["No submission deadline published"] };
  }
  const days = (s.deadlineAt.getTime() - now.getTime()) / 86400000;
  let score: number;
  if (days <= 0) score = 0;
  else if (days < 7) score = 30;
  else if (days < 14) score = 60;
  else if (days <= 45) score = 100;
  else score = 85;
  return { key: "timing", label: "Timing and readiness", score, weight: 0, evidence: [days <= 0 ? "Submission deadline has passed" : `${Math.floor(days)} days until the submission deadline`], missing: [] };
}

export function scoreSubject(s: Subject, p: Profile, w: Partial<Weights> | null = null, now = new Date()): MatchResult {
  const weights = normalizeWeights(w);
  const elig = eligibility(s);
  const comps: Component[] = [technical(s, p), elig, commercial(s, p), geographic(s, p), experience(s, p), timing(s, now)];
  for (const c of comps) c.weight = round(weights[c.key]);
  // Service gate, as on a services marketplace: when the company lists its services,
  // a subject that needs none of them cannot be a strong lead, however good its timing.
  const offered = new Set(p.capabilities.filter((c) => c.status === "confirmed" || c.status === "claimed_unverified").map((c) => c.code));
  const serviceMatch = s.industries.some((i) => offered.has(i));
  const gated = offered.size > 0 && !serviceMatch;
  const raw = comps.reduce((sum, c) => sum + (c.score * weights[c.key]) / 100, 0);
  const total = round(gated ? raw * 0.5 : raw);
  const C = Object.fromEntries(comps.map((c) => [c.key, c.score])) as Record<keyof Weights, number>;

  const disq = checkExclusions(s, p);
  if (s.eligibility?.status === "not_eligible") disq.push("Eligibility assessment found a mandatory requirement NIKSOL does not meet");
  const status = s.status;
  const deadlinePassed = !!s.deadlineAt && s.deadlineAt.getTime() <= now.getTime();
  const isTender = s.kind === "tender";
  const closedForBidding = isTender && (deadlinePassed || ["cancelled", "closed", "awarded", "award_pending"].includes(status) || s.noticeKind === "contract_award_notice");

  const supplyShare = s.industries.filter((i) => SUPPLY_CODES.has(i)).length;
  const consultShare = s.industries.filter((i) => CONSULTANCY_CODES.has(i)).length;
  const subShare = s.industries.filter((i) => SUBCONTRACT_CODES.has(i)).length;
  const big = p.preferredMaxUsd !== null && s.valueUsd !== null && s.valueUsd > p.preferredMaxUsd;

  // Route scores (null = route does not apply to this subject)
  const st = p.strategy ?? DEFAULT_STRATEGY;
  const home = !!s.countryCode && !!p.headquartersCountry && s.countryCode === p.headquartersCountry;
  const foreignNeedsJv = isTender && !home && st.foreignPrimeRequiresJv;
  const openForBids = isTender && !closedForBidding && s.noticeKind !== "procurement_plan";
  // Home market with a direct-bid policy: NIKSOL bids alone, whatever the size.
  const direct = !openForBids || foreignNeedsJv ? null : round(clamp(total + (home && st.homeDirect ? 10 : 0)));
  const subBase = C.technical * 0.45 + C.timing * 0.2 + C.geographic * 0.15 + C.experience * 0.1 + (subShare ? 10 : 0);
  const subcontract = !st.subcontractingOpen ? null
    : s.kind === "award" ? round(clamp(subBase + (s.supplierCount > 0 ? 0 : -15)))
    : isTender && status !== "cancelled" && (big || (!home && st.foreignPrimeRequiresJv)) ? round(clamp(subBase * 0.6)) : null; // indirect: depends on who wins
  // JV: required abroad under the policy; otherwise only when NIKSOL lacks size or local presence.
  const localExperience = !!s.countryCode && (p.geographicExperience.includes(s.countryCode) || p.headquartersCountry === s.countryCode);
  const jv = !openForBids ? null
    : foreignNeedsJv ? round(clamp(total + 5 + (big ? 10 : 0)))
    : home && st.homeDirect ? null
    : round(clamp(total * 0.7 + (big ? 25 : 0) + (s.biddingScope === "international" && !localExperience ? 8 : 0) + (s.biddingScope === "national" && !localExperience ? 12 : 0)));
  const supplyScore = round(clamp(C.technical * 0.6 + C.commercial * 0.15 + C.timing * 0.15 + 10));
  // Supply route only for supply-only packages; supply-and-install works are a direct, JV or subcontract job.
  const worksScope = s.industries.some((i) => CORE_SOLAR.has(i) || i === "epc_general" || i === "commissioning_testing" || i === "civil_works")
    || /\b(install(ation)?|construct(ion)?|erection|commissioning|epc|turnkey)\b/.test(textOf(s));
  const supply = !supplyShare || !st.supplyOpen || worksScope ? null : isTender ? (closedForBidding ? null : supplyScore) : round(clamp(C.technical * 0.6 + C.timing * 0.3));

  const routes = { direct_bid: direct, subcontract, jv, supply };
  let bestRoute: MatchResult["bestRoute"] = "monitor";
  let best = -1;
  for (const [k, v] of Object.entries(routes) as [keyof typeof routes, number | null][]) if (v !== null && v > best) { best = v; bestRoute = k; }
  if (best < 20) bestRoute = "monitor";

  const strengths = comps.filter((c) => c.score >= 70).map((c) => `${c.label}: ${c.evidence[0] ?? "strong"}`);
  const risks: string[] = [];
  if (deadlinePassed && isTender) risks.push("Submission deadline has passed");
  if (C.timing > 0 && C.timing <= 30 && isTender) risks.push("Very little time before the deadline");
  if (big && !(home && st.homeDirect)) risks.push("Contract size exceeds NIKSOL's preferred range");
  if (foreignNeedsJv && openForBids) risks.push("Outside Pakistan: a prime bid needs a JV partner with local registration and experience");
  if (s.biddingScope === "national") risks.push("Notice indicates national competitive bidding; foreign participation may be restricted");
  if (elig.status !== "eligible") risks.push(elig.status === "unknown" ? "Eligibility not verified" : `Eligibility: ${elig.status.replace(/_/g, " ")}`);
  if (!s.solar && !s.industries.some((i) => CORE_SOLAR.has(i))) risks.push("Not a core solar scope; check fit carefully");
  if (gated) risks.unshift("None of NIKSOL's listed services match this scope; score halved");
  const missing = [...new Set(comps.flatMap((c) => c.missing))];

  const disqualified = disq.length > 0;
  let action: string;
  if (disqualified) action = "Do not pursue: an explicit exclusion or mandatory requirement applies.";
  else if (bestRoute === "monitor") action = "Monitor. Current evidence does not support pursuing this opportunity.";
  else if (bestRoute === "direct_bid" && home && st.homeDirect) action = elig.status === "unknown" ? "Home market: bid directly. Run the eligibility check against the bid documents, then assign a bid owner." : "Home market: prepare a direct bid and assign an owner.";
  else if (bestRoute === "direct_bid") action = elig.status === "unknown" ? "Run the eligibility check, then decide on a direct bid." : "Prepare a direct bid: assign an owner and build the bid checklist.";
  else if (bestRoute === "subcontract") action = s.kind === "award" ? "Research the awarded contractor and prepare a subcontracting introduction (draft only)." : "Track likely bidders and prepare a subcontracting approach.";
  else if (bestRoute === "jv" && foreignNeedsJv) action = "Bid as a JV: find a local partner with registration and reference projects in this country, agree roles (NIKSOL: solar design, EPC and commissioning), and check the tender's JV rules.";
  else if (bestRoute === "jv") action = "Identify partners with the experience and size NIKSOL lacks, and check the tender's JV rules.";
  else action = "Assess equipment supply: confirm product scope and supply capability.";
  if (consultShare && !disqualified && bestRoute !== "monitor") action += " Consultancy scope present.";

  return {
    total: disqualified ? Math.min(total, 10) : total,
    routes,
    bestRoute: disqualified ? "monitor" : bestRoute,
    components: comps,
    strengths,
    risks,
    missing,
    eligibilityStatus: elig.status,
    disqualified,
    disqualificationReasons: disq,
    recommendedAction: action,
    weights,
  };
}
