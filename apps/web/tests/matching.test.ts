import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS, normalizeWeights, scoreSubject, type Profile, type Subject } from "@/lib/matching/engine";

const now = new Date("2026-12-08T00:00:00Z");
const emptyProfile: Profile = {
  version: 1, headquartersCountry: null, targetCountries: [], geographicExperience: [], preferredMinUsd: null, preferredMaxUsd: null,
  maxBidSecurityUsd: null, annualTurnoverUsd: null, capabilities: [], references: [], certificationsConfirmed: 0, exclusions: [],
};
const fullProfile: Profile = {
  ...emptyProfile, headquartersCountry: "PK", targetCountries: ["UZ", "KE"], geographicExperience: ["PK"], preferredMinUsd: 500_000, preferredMaxUsd: 20_000_000,
  capabilities: [{ code: "pv_systems", status: "confirmed" }, { code: "utility_solar", status: "confirmed" }, { code: "inverter_supply", status: "claimed_unverified" }],
  references: [{ capabilityCodes: ["pv_systems"], countryCode: "PK", status: "confirmed", yearCompleted: 2024 }],
};
function tender(over: Partial<Subject> = {}): Subject {
  return {
    kind: "tender", id: "t1", title: "Design, supply and installation of 10 MW solar PV plant", description: null, industries: ["pv_systems", "utility_solar"],
    relevance: 90, solar: true, countryCode: "UZ", countryTier: 1, countryEnabled: true, valueUsd: 8_000_000, valueDisclosed: true, status: "open",
    noticeKind: "invitation_for_bids", deadlineAt: new Date("2027-01-10T00:00:00Z"), publishedAt: new Date("2026-12-01T00:00:00Z"), awardDate: null,
    biddingScope: "international", fundingCode: "WB", procurementMethod: null, supplierCountries: [], supplierCount: 0, eligibility: null, ...over,
  };
}

describe("matching engine", () => {
  it("uses the 30/25/15/10/10/10 default weights", () => {
    expect(DEFAULT_WEIGHTS).toEqual({ technical: 30, eligibility: 25, commercial: 15, geographic: 10, experience: 10, timing: 10 });
    const w = normalizeWeights({ technical: 60 });
    expect(Object.values(w).reduce((a, b) => a + b, 0)).toBeCloseTo(100);
  });

  it("never marks eligibility as eligible without an assessment", () => {
    const r = scoreSubject(tender(), fullProfile, null, now);
    expect(r.eligibilityStatus).toBe("unknown");
    expect(r.components.find((c) => c.key === "eligibility")!.score).toBe(0);
    expect(r.missing.join(" ")).toMatch(/Eligibility has not been assessed/);
  });

  it("gives an empty profile no capability or experience credit", () => {
    const r = scoreSubject(tender(), emptyProfile, null, now);
    expect(r.components.find((c) => c.key === "technical")!.score).toBeLessThanOrEqual(50);
    expect(r.components.find((c) => c.key === "experience")!.score).toBe(0);
    expect(r.total).toBeLessThan(scoreSubject(tender(), fullProfile, null, now).total);
  });

  it("explains every component with evidence and a breakdown", () => {
    const r = scoreSubject(tender(), fullProfile, null, now);
    expect(r.components).toHaveLength(6);
    expect(r.components.find((c) => c.key === "technical")!.evidence.join(" ")).toMatch(/Confirmed NIKSOL capabilities/);
    expect(r.routes.direct_bid).not.toBeNull();
    expect(r.recommendedAction).toMatch(/eligibility/i);
  });

  it("lets explicit exclusions override attractive scores", () => {
    const p = { ...fullProfile, exclusions: [{ type: "financing_structure", value: "interest-bearing loan", isShariah: true }] };
    const r = scoreSubject(tender({ description: "Financed through an interest-bearing loan facility" }), p, null, now);
    expect(r.disqualified).toBe(true);
    expect(r.total).toBeLessThanOrEqual(10);
    expect(r.bestRoute).toBe("monitor");
    expect(r.disqualificationReasons[0]).toMatch(/Shariah/);
  });

  it("does not offer direct bidding after the deadline", () => {
    const r = scoreSubject(tender({ deadlineAt: new Date("2026-11-01T00:00:00Z"), status: "closed" }), fullProfile, null, now);
    expect(r.routes.direct_bid).toBeNull();
    expect(r.routes.jv).toBeNull();
    expect(r.risks).toContain("Submission deadline has passed");
  });

  it("scores awards for subcontracting, not direct bidding", () => {
    const r = scoreSubject(tender({ kind: "award", deadlineAt: null, awardDate: new Date("2026-11-15T00:00:00Z"), supplierCount: 1, status: "active" }), fullProfile, null, now);
    expect(r.routes.direct_bid).toBeNull();
    expect(r.routes.subcontract).not.toBeNull();
    expect(r.bestRoute).toBe("subcontract");
  });

  it("flags national bidding and oversized contracts as risks", () => {
    const r = scoreSubject(tender({ biddingScope: "national", valueUsd: 200_000_000 }), fullProfile, null, now);
    expect(r.risks.join(" ")).toMatch(/national competitive bidding/);
    expect(r.risks.join(" ")).toMatch(/exceeds/);
    expect(r.routes.jv!).toBeGreaterThan(0);
  });
});

describe("bidding strategy", () => {
  const niksol: Profile = { ...fullProfile, preferredMaxUsd: null, strategy: { homeDirect: true, foreignPrimeRequiresJv: true, subcontractingOpen: true, supplyOpen: true } };

  it("recommends a direct bid at home, with no JV, even for large contracts", () => {
    const r = scoreSubject(tender({ countryCode: "PK", valueUsd: 80_000_000 }), niksol, null, now);
    expect(r.bestRoute).toBe("direct_bid");
    expect(r.routes.jv).toBeNull();
    expect(r.recommendedAction).toMatch(/Home market/);
  });

  it("requires a JV for a prime bid abroad, and keeps subcontracting open", () => {
    const r = scoreSubject(tender({ countryCode: "UZ" }), niksol, null, now);
    expect(r.routes.direct_bid).toBeNull();
    expect(r.bestRoute).toBe("jv");
    expect(r.routes.subcontract).not.toBeNull();
    expect(r.risks.join(" ")).toMatch(/JV partner/);
  });

  it("drops subcontracting when the company does not subcontract", () => {
    const r = scoreSubject(tender({ countryCode: "UZ" }), { ...niksol, strategy: { ...niksol.strategy!, subcontractingOpen: false } }, null, now);
    expect(r.routes.subcontract).toBeNull();
  });
});

describe("service gate", () => {
  it("halves the score of a subject that matches none of the listed services", () => {
    const roads = tender({ title: "Rehabilitation of urban roads", industries: ["civil_works"], relevance: 30, solar: false });
    const r = scoreSubject(roads, fullProfile, null, now);
    const solar = scoreSubject(tender(), fullProfile, null, now);
    expect(r.risks[0]).toMatch(/None of NIKSOL's listed services/);
    expect(r.total).toBeLessThan(solar.total / 2);
  });
});
