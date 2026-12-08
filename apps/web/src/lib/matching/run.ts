import "server-only";
import { createHash } from "node:crypto";
import type { Tx } from "../db";
import { DEFAULT_STRATEGY, ENGINE_VERSION, scoreSubject, type Profile, type Subject, type Weights } from "./engine";

export async function loadWeights(tx: Tx, orgId: string): Promise<Partial<Weights> | null> {
  const rows = await tx`select value from public.application_settings where key = 'matching.default_weights'
                        and (organization_id = ${orgId} or organization_id is null) order by organization_id nulls last limit 1`;
  return (rows[0]?.value as Partial<Weights>) ?? null;
}

export async function loadThresholds(tx: Tx, orgId: string): Promise<{ high_match: number; notify_min: number; relevance_min: number }> {
  const rows = await tx`select value from public.application_settings where key = 'matching.thresholds'
                        and (organization_id = ${orgId} or organization_id is null) order by organization_id nulls last limit 1`;
  return { high_match: 70, notify_min: 60, relevance_min: 15, ...((rows[0]?.value as object) ?? {}) };
}

export async function loadProfile(tx: Tx, orgId: string): Promise<Profile> {
  const [p] = await tx`
    select version, headquarters_country, bidding_strategy, coalesce(target_countries, '{}') as target_countries, case when field_provenance->'geographic_experience'->>'status' = 'confirmed' then coalesce(geographic_experience, '{}') else '{}' end as geo,
      public.convert_to_usd(preferred_project_min, preferred_project_currency, current_date) as min_usd,
      public.convert_to_usd(preferred_project_max, preferred_project_currency, current_date) as max_usd,
      case when field_provenance->'max_bid_security'->>'status' = 'confirmed' then public.convert_to_usd(max_bid_security, bid_security_currency, current_date) end as bid_sec_usd,
      case when field_provenance->'annual_turnover'->>'status' = 'confirmed' then public.convert_to_usd(annual_turnover, turnover_currency, current_date) end as turnover_usd
    from public.company_profiles where organization_id = ${orgId}`;
  const caps = await tx`select capability_code, status::text, max_capacity_mw from public.company_capabilities where organization_id = ${orgId}`;
  const refs = await tx`select coalesce(capability_codes, '{}') as codes, country_code, status::text, year_completed from public.company_project_references where organization_id = ${orgId}`;
  const [{ certs }] = await tx`select count(*)::int as certs from public.company_certifications where organization_id = ${orgId} and status = 'confirmed' and (valid_until is null or valid_until >= current_date)`;
  const exclusions = await tx`select exclusion_type, value, reason, is_shariah from public.company_exclusions where organization_id = ${orgId}`;
  return {
    version: p?.version ?? 0,
    strategy: {
      homeDirect: p?.bidding_strategy?.home_direct ?? DEFAULT_STRATEGY.homeDirect,
      foreignPrimeRequiresJv: p?.bidding_strategy?.foreign_prime_requires_jv ?? DEFAULT_STRATEGY.foreignPrimeRequiresJv,
      subcontractingOpen: p?.bidding_strategy?.subcontracting_open ?? DEFAULT_STRATEGY.subcontractingOpen,
      supplyOpen: p?.bidding_strategy?.supply_open ?? DEFAULT_STRATEGY.supplyOpen,
    },
    headquartersCountry: p?.headquarters_country?.trim() ?? null,
    targetCountries: (p?.target_countries ?? []).map((c: string) => c.trim().toUpperCase()),
    geographicExperience: (p?.geo ?? []).map((c: string) => c.trim().toUpperCase()),
    preferredMinUsd: p?.min_usd ?? null,
    preferredMaxUsd: p?.max_usd ?? null,
    maxBidSecurityUsd: p?.bid_sec_usd ?? null,
    annualTurnoverUsd: p?.turnover_usd ?? null,
    capabilities: caps.map((c) => ({ code: c.capability_code, status: c.status, maxCapacityMw: c.max_capacity_mw })),
    references: refs.map((r) => ({ capabilityCodes: r.codes, countryCode: r.country_code?.trim() ?? null, status: r.status, yearCompleted: r.year_completed })),
    certificationsConfirmed: certs,
    exclusions: exclusions.map((e) => ({ type: e.exclusion_type, value: e.value, reason: e.reason, isShariah: e.is_shariah })),
  };
}

type Scope = { tenderIds?: string[]; awardIds?: string[]; all?: boolean };

const TENDER_SQL = `
  select t.id, t.title, t.description, coalesce(t.industries, '{}') as industries, t.relevance_score,
    coalesce((t.classification->>'solar')::boolean, false) as solar, t.country_code, c.priority_tier, coalesce(c.collection_enabled, false) as enabled,
    public.convert_to_usd(t.estimated_value, t.currency, coalesce(t.published_at::date, current_date)) as value_usd,
    coalesce(t.value_is_disclosed, t.estimated_value is not null) as disclosed,
    public.effective_tender_status(t.lifecycle_status, t.deadline_at, t.notice_kind, t.published_at, now())::text as status,
    t.notice_kind::text, t.deadline_at, t.published_at, t.bidding_scope, f.code as funding_code, pe.name as buyer_name, t.procurement_method,
    e.status as elig_status, e.gaps as elig_gaps
  from public.tenders t
  left join public.countries c on c.code = t.country_code
  left join public.funding_organizations f on f.id = t.funding_organization_id
  left join public.procuring_entities pe on pe.id = t.procuring_entity_id
  left join lateral (select status, gaps from public.eligibility_assessments ea where ea.tender_id = t.id and ea.organization_id = $1 order by created_at desc limit 1) e on true
  where t.duplicate_of is null and t.is_demo = false and coalesce(t.relevance_score, 0) >= $2`;

const AWARD_SQL = `
  select a.id, a.title, a.description, coalesce(a.industries, '{}') as industries, a.relevance_score,
    coalesce((a.classification->>'solar')::boolean, false) as solar, a.country_code, c.priority_tier, coalesce(c.collection_enabled, false) as enabled,
    public.convert_to_usd(a.amount, a.currency, coalesce(a.award_date, current_date)) as value_usd, a.amount is not null as disclosed,
    coalesce(a.status, 'active') as status, a.award_date, f.code as funding_code, pe.name as buyer_name, a.procurement_method,
    (select coalesce(array_agg(distinct s.supplier_country_code) filter (where s.supplier_country_code is not null), '{}') from public.contract_award_suppliers s where s.award_id = a.id) as supplier_countries,
    (select count(*)::int from public.contract_award_suppliers s where s.award_id = a.id) as supplier_count
  from public.contract_awards a
  left join public.countries c on c.code = a.country_code
  left join public.funding_organizations f on f.id = a.funding_organization_id
  left join public.procuring_entities pe on pe.id = a.procuring_entity_id
  where $1::uuid is not null and a.duplicate_of is null and a.is_demo = false and coalesce(a.relevance_score, 0) >= $2`;

function toSubjectTender(r: Record<string, any>): Subject {
  return {
    kind: "tender", id: r.id, title: r.title, description: r.description, industries: r.industries, relevance: r.relevance_score, solar: r.solar,
    countryCode: r.country_code?.trim() ?? null, countryTier: r.priority_tier, countryEnabled: r.enabled, valueUsd: r.value_usd, valueDisclosed: r.disclosed,
    status: r.status, noticeKind: r.notice_kind, deadlineAt: r.deadline_at, publishedAt: r.published_at, awardDate: null, biddingScope: r.bidding_scope,
    fundingCode: r.funding_code, buyerName: r.buyer_name, procurementMethod: r.procurement_method, supplierCountries: [], supplierCount: 0,
    eligibility: r.elig_status ? { status: r.elig_status, gaps: r.elig_gaps ?? [] } : null,
  };
}
function toSubjectAward(r: Record<string, any>): Subject {
  return {
    kind: "award", id: r.id, title: r.title ?? "Untitled award", description: r.description, industries: r.industries, relevance: r.relevance_score, solar: r.solar,
    countryCode: r.country_code?.trim() ?? null, countryTier: r.priority_tier, countryEnabled: r.enabled, valueUsd: r.value_usd, valueDisclosed: r.disclosed,
    status: r.status, noticeKind: "contract_award_notice", deadlineAt: null, publishedAt: null, awardDate: r.award_date, biddingScope: null,
    fundingCode: r.funding_code, buyerName: r.buyer_name, procurementMethod: r.procurement_method, supplierCountries: r.supplier_countries ?? [], supplierCount: r.supplier_count,
    eligibility: null,
  };
}

/**
 * Recompute matches for one organization. Unchanged inputs (same subject
 * state, profile version, weights and engine) are skipped via subject_hash.
 */
export async function computeMatches(tx: Tx, orgId: string, scope: Scope = { all: true }, now = new Date()) {
  const [profile, weights, thresholds] = await Promise.all([loadProfile(tx, orgId), loadWeights(tx, orgId), loadThresholds(tx, orgId)]);
  const minRel = thresholds.relevance_min;
  let tenderRows: Record<string, any>[] = [];
  let awardRows: Record<string, any>[] = [];
  if (scope.all) {
    tenderRows = await tx.unsafe(TENDER_SQL + ` and (t.deadline_at is null or t.deadline_at > now() - interval '30 days')`, [orgId, minRel]);
    awardRows = await tx.unsafe(AWARD_SQL + ` and (a.award_date is null or a.award_date > current_date - 730)`, [orgId, minRel]);
  } else {
    if (scope.tenderIds?.length) tenderRows = await tx.unsafe(TENDER_SQL + ` and t.id = any($3::uuid[])`, [orgId, minRel, scope.tenderIds]);
    if (scope.awardIds?.length) awardRows = await tx.unsafe(AWARD_SQL + ` and a.id = any($3::uuid[])`, [orgId, minRel, scope.awardIds]);
  }
  const subjects = [...tenderRows.map(toSubjectTender), ...awardRows.map(toSubjectAward)];
  const day = now.toISOString().slice(0, 10); // timing changes daily
  let written = 0;
  const highMatches: { kind: string; id: string; total: number }[] = [];
  for (const s of subjects) {
    const hash = createHash("sha256").update(JSON.stringify([ENGINE_VERSION, profile.version, profile, weights, s, day])).digest("hex").slice(0, 32);
    const col = s.kind === "tender" ? "tender_id" : "award_id";
    const existing = await tx.unsafe(`select id, subject_hash, total_score from public.opportunity_matches where organization_id = $1 and ${col} = $2`, [orgId, s.id]);
    if (existing[0]?.subject_hash === hash) continue;
    const r = scoreSubject(s, profile, weights, now);
    const vals = [
      orgId, s.kind === "tender" ? s.id : null, s.kind === "award" ? s.id : null, r.total, r.routes.direct_bid, r.routes.subcontract, r.routes.jv, r.routes.supply,
      r.bestRoute === "monitor" ? "none" : r.bestRoute, r.components, r.components.flatMap((c) => c.evidence.map((e) => ({ component: c.key, text: e }))),
      r.strengths, r.risks, r.missing, r.recommendedAction, r.eligibilityStatus, r.disqualified, r.disqualificationReasons, r.weights,
      ENGINE_VERSION, profile.version, hash,
    ];
    if (existing[0]) {
      await tx.unsafe(`update public.opportunity_matches set total_score=$1, direct_bid_score=$2, subcontract_score=$3, jv_score=$4, supply_score=$5, best_route=$6,
        component_scores=$7::jsonb, evidence=$8::jsonb, strengths=$9, risks=$10, missing_information=$11, recommended_action=$12, eligibility_status=$13,
        disqualified=$14, disqualification_reasons=$15, weights=$16::jsonb, engine_version=$17, profile_version=$18, subject_hash=$19, computed_at=now(), updated_at=now()
        where id = $20`, [...vals.slice(3), existing[0].id]);
    } else {
      await tx.unsafe(`insert into public.opportunity_matches (organization_id, tender_id, award_id, total_score, direct_bid_score, subcontract_score, jv_score, supply_score,
        best_route, component_scores, evidence, strengths, risks, missing_information, recommended_action, eligibility_status, disqualified, disqualification_reasons,
        weights, engine_version, profile_version, subject_hash, computed_at)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13,$14,$15,$16,$17,$18,$19::jsonb,$20,$21,$22, now())`, vals);
    }
    written++;
    const prev = existing[0]?.total_score ?? 0;
    if (!r.disqualified && r.total >= thresholds.notify_min && prev < thresholds.notify_min) highMatches.push({ kind: s.kind, id: s.id, total: r.total });
  }
  // Subjects that dropped out of scope (e.g. reclassified as irrelevant) keep no stale
  // scores, unless the team has already acted on them.
  let removed = 0;
  if (scope.all) {
    const r = await tx`
      delete from public.opportunity_matches m
      where m.organization_id = ${orgId} and m.user_status = 'new' and m.assigned_to is null
        and ((m.tender_id is not null and not (m.tender_id = any(${tenderRows.map((t) => t.id)}::uuid[])))
          or (m.award_id is not null and not (m.award_id = any(${awardRows.map((a) => a.id)}::uuid[]))))
        and not exists (select 1 from public.tender_applications ta where ta.tender_id = m.tender_id and ta.organization_id = m.organization_id)`;
    removed = r.count;
  }
  return { evaluated: subjects.length, written, removed, highMatches };
}
