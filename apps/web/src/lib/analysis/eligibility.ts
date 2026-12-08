/**
 * Rule-based eligibility assessment. Compares quoted tender passages with
 * CONFIRMED profile facts only. A check passes only with evidence on both
 * sides; anything unverifiable is "unknown" and keeps the overall result
 * at needs_review or unknown — never "eligible" by default.
 * Decision support only, not a legal or procurement eligibility guarantee.
 */
import type { Extraction } from "./extract";

export type CheckStatus = "met" | "not_met" | "unknown" | "info";
export type Check = { key: string; label: string; status: CheckStatus; mandatory: boolean; tenderEvidence: string | null; profileEvidence: string | null; note: string };
export type EligibilityProfile = {
  turnoverUsd: number | null; maxBidSecurityUsd: number | null; confirmedCertifications: string[]; confirmedReferencesInScope: number;
  headquartersCountry: string | null; localPresence: string[]; // countries with registration/presence
};
export type EligibilityStatus = "eligible" | "likely_eligible" | "needs_review" | "not_eligible" | "unknown";

const MULT: Record<string, number> = { thousand: 1e3, k: 1e3, million: 1e6, m: 1e6, mn: 1e6, billion: 1e9, bn: 1e9 };
const CUR: Record<string, string> = { "us$": "USD", usd: "USD", "$": "USD", eur: "EUR", "€": "EUR", euro: "EUR", euros: "EUR", zar: "ZAR", r: "ZAR", gbp: "GBP", "£": "GBP", pkr: "PKR", inr: "INR", kes: "KES", ngn: "NGN", xof: "XOF", fcfa: "XOF", cfa: "XOF", sar: "SAR", aed: "AED", egp: "EGP", tzs: "TZS", ugx: "UGX", ghs: "GHS", etb: "ETB", bdt: "BDT", uzs: "UZS", cny: "CNY", jpy: "JPY" };

export function parseMoneyMentions(text: string): { amount: number; currency: string; raw: string }[] {
  const out: { amount: number; currency: string; raw: string }[] = [];
  const re = /(us\$|usd|eur|€|euros?|zar|gbp|£|pkr|inr|kes|ngn|xof|fcfa|cfa|sar|aed|egp|tzs|ugx|ghs|etb|bdt|uzs|cny|jpy|\$)\s?(\d{1,3}(?:[ ,. ]\d{3})+|\d+(?:[.,]\d+)?)\s?(thousand|million|billion|mn|bn|m|k)?\b|(\d{1,3}(?:[ ,. ]\d{3})+|\d+(?:[.,]\d+)?)\s?(thousand|million|billion|mn|bn)?\s?(us\$|usd|eur|euros?|zar|gbp|pkr|inr|kes|ngn|xof|fcfa|cfa|sar|aed|egp|tzs|ugx|ghs|etb|bdt|uzs)\b/gi;
  for (const m of text.matchAll(re)) {
    const cur = (m[1] ?? m[6] ?? "").toLowerCase();
    let numStr = (m[2] ?? m[4] ?? "").replace(/ /g, " ");
    const mult = (m[3] ?? m[5] ?? "").toLowerCase();
    // thousands separators: "1,000,000" / "1.000.000" / "1 000 000"; decimals only with a multiplier ("2.5 million")
    if (/^\d{1,3}([ ,.]\d{3})+$/.test(numStr) && !(mult && /[.,]\d{1,2}$/.test(numStr))) numStr = numStr.replace(/[ ,.]/g, "");
    else numStr = numStr.replace(",", ".");
    const amount = Number(numStr) * (MULT[mult] ?? 1);
    if (Number.isFinite(amount) && amount > 0 && CUR[cur]) out.push({ amount, currency: CUR[cur], raw: m[0] });
  }
  return out;
}

export function assessEligibility(ex: Extraction[], p: EligibilityProfile, ctx: { deadlinePassed: boolean; biddingScope: string | null; countryCode: string | null }, toUsd: (amount: number, currency: string) => number | null): { status: EligibilityStatus; checks: Check[]; gaps: string[] } {
  const by = Object.fromEntries(ex.map((e) => [e.field, e]));
  const first = (f: string) => by[f]?.passages[0]?.text ?? null;
  const checks: Check[] = [];

  checks.push(ctx.deadlinePassed
    ? { key: "deadline", label: "Submission window", status: "not_met", mandatory: true, tenderEvidence: "Deadline has passed", profileEvidence: null, note: "Bids can no longer be submitted." }
    : { key: "deadline", label: "Submission window", status: "met", mandatory: true, tenderEvidence: "Deadline in the future or not stated", profileEvidence: null, note: "" });

  // Turnover
  const tPass = first("turnover");
  if (tPass) {
    const req = parseMoneyMentions(tPass)[0];
    const reqUsd = req ? toUsd(req.amount, req.currency) : null;
    if (reqUsd !== null && p.turnoverUsd !== null) checks.push({ key: "turnover", label: "Minimum turnover", status: p.turnoverUsd >= reqUsd ? "met" : "not_met", mandatory: true, tenderEvidence: tPass, profileEvidence: `Confirmed turnover ≈ USD ${Math.round(p.turnoverUsd).toLocaleString("en-US")}`, note: `Requirement ≈ USD ${Math.round(reqUsd).toLocaleString("en-US")}` });
    else checks.push({ key: "turnover", label: "Minimum turnover", status: "unknown", mandatory: true, tenderEvidence: tPass, profileEvidence: p.turnoverUsd === null ? "Annual turnover not confirmed in profile" : null, note: reqUsd === null ? "Requirement amount could not be read or converted with a documented rate" : "" });
  }
  // Bid security
  const bPass = first("bid_security");
  if (bPass) {
    const req = parseMoneyMentions(bPass)[0];
    const reqUsd = req ? toUsd(req.amount, req.currency) : null;
    if (reqUsd !== null && p.maxBidSecurityUsd !== null) checks.push({ key: "bid_security", label: "Bid security capacity", status: p.maxBidSecurityUsd >= reqUsd ? "met" : "not_met", mandatory: true, tenderEvidence: bPass, profileEvidence: `Maximum bid security ≈ USD ${Math.round(p.maxBidSecurityUsd).toLocaleString("en-US")}`, note: "" });
    else checks.push({ key: "bid_security", label: "Bid security capacity", status: "unknown", mandatory: true, tenderEvidence: bPass, profileEvidence: p.maxBidSecurityUsd === null ? "Bid security capacity not set in profile" : null, note: /declaration/i.test(bPass) ? "A bid-securing declaration may be accepted instead of a guarantee." : "" });
  }
  // Experience
  const xPass = first("minimum_experience");
  if (xPass) {
    const n = Number((xPass.match(/\((\d+)\)|\b(\d+)\s+(?:similar|contracts|projects)/i) ?? [])[1] ?? (xPass.match(/\b(\d+)\s+(?:similar|contracts|projects)/i) ?? [])[1] ?? NaN);
    const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
    const wordN = Object.entries(words).find(([w]) => new RegExp(`\\b${w}\\b`, "i").test(xPass))?.[1];
    const need = Number.isFinite(n) ? n : wordN ?? null;
    if (need !== null && p.confirmedReferencesInScope > 0) checks.push({ key: "experience", label: "Similar experience", status: p.confirmedReferencesInScope >= need ? "met" : "not_met", mandatory: true, tenderEvidence: xPass, profileEvidence: `${p.confirmedReferencesInScope} confirmed reference(s) in matching categories`, note: "Check the size and recency rules in the bidding document." });
    else checks.push({ key: "experience", label: "Similar experience", status: "unknown", mandatory: true, tenderEvidence: xPass, profileEvidence: p.confirmedReferencesInScope ? `${p.confirmedReferencesInScope} confirmed reference(s)` : "No confirmed project references in matching categories", note: "" });
  }
  // Certifications
  const cPass = first("certifications");
  if (cPass) {
    const required = [...cPass.matchAll(/\b(iso|iec)\s?(\d{4,5})/gi)].map((m) => `${m[1].toUpperCase()} ${m[2]}`);
    if (required.length) {
      const have = p.confirmedCertifications.map((c) => c.toUpperCase().replace(/\s+/g, " "));
      const missing = required.filter((r) => !have.some((h) => h.includes(r)));
      checks.push({ key: "certifications", label: "Certifications", status: missing.length ? (have.length ? "not_met" : "unknown") : "met", mandatory: true, tenderEvidence: cPass, profileEvidence: have.length ? `Confirmed: ${have.join(", ")}` : "No confirmed certifications in profile", note: missing.length ? `Not confirmed: ${missing.join(", ")}` : "" });
    } else checks.push({ key: "certifications", label: "Certifications / licences", status: "unknown", mandatory: false, tenderEvidence: cPass, profileEvidence: null, note: "Specific certificate not identified; read the bidding document." });
  }
  // Local registration / national bidding
  const lPass = first("local_registration");
  if (lPass || ctx.biddingScope === "national") {
    const local = ctx.countryCode ? p.localPresence.includes(ctx.countryCode) || p.headquartersCountry === ctx.countryCode : false;
    checks.push({ key: "local_registration", label: "Local registration / foreign participation", status: local ? "met" : "unknown", mandatory: true, tenderEvidence: lPass ?? "Notice indicates national competitive bidding", profileEvidence: local ? `Registered or present in ${ctx.countryCode}` : `No confirmed registration in ${ctx.countryCode ?? "the country"}`, note: local ? "" : "Confirm whether foreign firms may bid or need a local partner under this tender's rules." });
  }
  const jPass = first("jv_requirements");
  if (jPass) checks.push({ key: "jv", label: "Joint venture rules", status: "info", mandatory: false, tenderEvidence: jPass, profileEvidence: null, note: "Read with the partner finder if a JV route is considered." });
  const sPass = first("site_visit");
  if (sPass) checks.push({ key: "site_visit", label: "Site visit / pre-bid meeting", status: "info", mandatory: false, tenderEvidence: sPass, profileEvidence: null, note: "Check whether attendance is mandatory." });

  const mandatory = checks.filter((c) => c.mandatory);
  const gaps = checks.filter((c) => c.status === "unknown" || c.status === "not_met").map((c) => `${c.label}: ${c.status === "not_met" ? "not met" : "not verified"}`);
  let status: EligibilityStatus;
  const substantive = mandatory.filter((c) => c.key !== "deadline");
  if (mandatory.some((c) => c.status === "not_met")) status = "not_eligible";
  else if (!substantive.length) status = "unknown";
  else if (substantive.every((c) => c.status === "met")) status = substantive.length >= 3 ? "eligible" : "likely_eligible";
  else if (substantive.some((c) => c.status === "met")) status = "needs_review";
  else status = "unknown";
  if (!substantive.length) gaps.push("The available text states no verifiable eligibility requirements; obtain the bidding documents.");
  return { status, checks, gaps };
}
