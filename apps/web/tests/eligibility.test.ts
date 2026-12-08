import { describe, expect, it } from "vitest";
import { extractRequirements } from "@/lib/analysis/extract";
import { assessEligibility, parseMoneyMentions } from "@/lib/analysis/eligibility";

const usd = (a: number, c: string) => (c === "USD" ? a : c === "EUR" ? a * 1.1 : null);
const text = "Minimum average annual turnover of USD 8 million is required. Bids must be accompanied by a Bid Security of USD 100,000. Bidders must have completed at least two (2) similar contracts.";
const ex = extractRequirements([{ text, source: "Notice" }]);
const ctx = { deadlinePassed: false, biddingScope: "international", countryCode: "KE" };

describe("eligibility rules", () => {
  it("parses money in several notations", () => {
    expect(parseMoneyMentions("USD 8 million")[0]).toMatchObject({ amount: 8e6, currency: "USD" });
    expect(parseMoneyMentions("US$ 100,000")[0]).toMatchObject({ amount: 1e5, currency: "USD" });
    expect(parseMoneyMentions("EUR 2.5 million")[0]).toMatchObject({ amount: 2.5e6, currency: "EUR" });
    expect(parseMoneyMentions("1 000 000 FCFA")[0]).toMatchObject({ amount: 1e6, currency: "XOF" });
  });
  it("returns unknown/needs review when the profile lacks confirmed facts", () => {
    const r = assessEligibility(ex, { turnoverUsd: null, maxBidSecurityUsd: null, confirmedCertifications: [], confirmedReferencesInScope: 0, headquartersCountry: "PK", localPresence: [] }, ctx, usd);
    expect(r.status).toBe("unknown");
    expect(r.gaps.length).toBeGreaterThan(0);
  });
  it("is eligible only when every mandatory check is evidenced", () => {
    const r = assessEligibility(ex, { turnoverUsd: 10e6, maxBidSecurityUsd: 500_000, confirmedCertifications: [], confirmedReferencesInScope: 3, headquartersCountry: "PK", localPresence: [] }, ctx, usd);
    expect(r.status).toBe("eligible");
  });
  it("fails a mandatory requirement explicitly", () => {
    const r = assessEligibility(ex, { turnoverUsd: 2e6, maxBidSecurityUsd: 500_000, confirmedCertifications: [], confirmedReferencesInScope: 3, headquartersCountry: "PK", localPresence: [] }, ctx, usd);
    expect(r.status).toBe("not_eligible");
    expect(r.checks.find((c) => c.key === "turnover")!.status).toBe("not_met");
  });
  it("blocks submission after the deadline", () => {
    const r = assessEligibility(ex, { turnoverUsd: 10e6, maxBidSecurityUsd: 5e5, confirmedCertifications: [], confirmedReferencesInScope: 3, headquartersCountry: null, localPresence: [] }, { ...ctx, deadlinePassed: true }, usd);
    expect(r.status).toBe("not_eligible");
  });
  it("never passes with no stated requirements", () => {
    const r = assessEligibility(extractRequirements([{ text: "Supply of solar lanterns.", source: "Notice" }]), { turnoverUsd: 1e9, maxBidSecurityUsd: 1e9, confirmedCertifications: [], confirmedReferencesInScope: 10, headquartersCountry: null, localPresence: [] }, ctx, usd);
    expect(r.status).toBe("unknown");
  });
});
