/**
 * Rule-based requirement extraction. Every finding quotes the passage it came
 * from so a person can verify it; nothing is paraphrased or inferred. Fields
 * with no matching passage are reported as "not found in the available text".
 * External text is treated purely as data.
 */
export type Extraction = { field: string; label: string; passages: { text: string; source: string; page?: number | null }[] };

export const EXTRACTION_FIELDS: { field: string; label: string; patterns: RegExp[] }[] = [
  { field: "scope_of_work", label: "Scope of work", patterns: [/\b(scope of (the )?(work|services|supply)|the works (comprise|include|consist)|objective of the (assignment|contract)|the (project|contract) (comprises|includes|involves)|description of (the )?(works|goods|services))/i, /\b(objet du march[eé]|consistance des travaux)/i] },
  { field: "technical_specifications", label: "Technical specifications", patterns: [/\b\d+(\.\d+)?\s?(mwp?|kwp?|kva|mva|kv|kwh|mwh)\b/i, /\b(technical specifications?|specifications? technique)/i] },
  { field: "required_equipment", label: "Required equipment", patterns: [/\b(pv modules?|solar panels?|inverters?|batter(y|ies)|transformers?|switchgear|mounting structures?|charge controllers?|pumps?|street ?lights?|meters?)\b/i] },
  { field: "eligibility", label: "Eligibility criteria", patterns: [/\b(eligib|qualification (criteria|requirements)|bidders? (must|shall|should) (be|have)|minimum qualification|conditions de participation|crit[eè]res de qualification)/i] },
  { field: "certifications", label: "Required certifications", patterns: [/\b(iso ?\d{4,5}|iec ?\d{4,5}|certif(ied|icate|ication)|licen[cs]e(d)? (by|from|with)|registered with)/i] },
  { field: "minimum_experience", label: "Minimum experience", patterns: [/\b(minimum (of )?\w+ \(?\d*\)? ?years?|at least \w+ \(?\d*\)? ?(similar|years)|similar (contracts?|projects?|assignments?)|experience (in|of) (at least|not less))/i, /\b(exp[ée]rience (minimale|similaire))/i] },
  { field: "turnover", label: "Turnover requirements", patterns: [/\b(turnover|chiffre d'affaires|annual revenue)/i] },
  { field: "financial_requirements", label: "Financial requirements", patterns: [/\b(financial (capacity|resources|statements)|line of credit|liquid assets|access to credit|audited (financial|accounts))/i] },
  { field: "bid_security", label: "Bid security", patterns: [/\b(bid (security|bond|guarantee)|tender (security|guarantee)|bid-securing declaration|garantie de soumission|caution(nement)? de soumission)/i] },
  { field: "performance_security", label: "Performance security", patterns: [/\b(performance (security|bond|guarantee)|garantie de bonne ex[ée]cution)/i] },
  { field: "submission_method", label: "Submission method", patterns: [/\b(electronic (submission|bidding)|e-?procurement|submitted (electronically|online|in sealed|through)|sealed (envelopes?|bids?)|bids? (must|shall|should) be (delivered|submitted)|submission (of bids|address))/i] },
  { field: "required_documents", label: "Required documentation", patterns: [/\b(bidding documents?|documents? (required|to be submitted)|must submit|shall submit|accompanied by|tax clearance|company registration (certificate|documents))/i] },
  { field: "local_registration", label: "Local registration requirements", patterns: [/\b(locally registered|registered in (the republic|[A-Z][a-z]+)|local (registration|presence|partner|content)|domestic preference|national (bidders|firms) only|csd|cidb)/i] },
  { field: "jv_requirements", label: "Joint venture requirements", patterns: [/\b(joint ventures?|consorti(um|a)|association|groupement|jv partners?|lead (partner|member))/i] },
  { field: "site_visit", label: "Site visit requirements", patterns: [/\b(site (visit|inspection)|pre-?bid (meeting|conference)|visite (de site|des lieux)|r[ée]union pr[ée]paratoire)/i] },
  { field: "deadlines", label: "Important deadlines", patterns: [/\b(deadline|closing date|no later than|not later than|on or before|date limite|bid opening|opening of bids|clarification)/i] },
  { field: "commercial_risks", label: "Potential commercial risks", patterns: [/\b(liquidated damages|penalt(y|ies)|retention|advance payment|price adjustment|currency of payment|payment terms?|force majeure|exchange rate)/i] },
];

const SPLIT = /(?<=[.;:!?])\s+(?=[A-Z0-9(«"'])|\n{1,}/;

export function sentences(text: string): string[] {
  return text
    .replace(/\r/g, "")
    .split(SPLIT)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 12 && s.length <= 900);
}

export function extractRequirements(docs: { text: string; source: string; page?: number | null }[], maxPerField = 4): Extraction[] {
  const all = docs.flatMap((d) => sentences(d.text).map((s) => ({ text: s, source: d.source, page: d.page ?? null })));
  return EXTRACTION_FIELDS.map((f) => {
    const seen = new Set<string>();
    const passages = [];
    for (const s of all) {
      if (passages.length >= maxPerField) break;
      if (f.patterns.some((p) => p.test(s.text)) && !seen.has(s.text)) {
        seen.add(s.text);
        passages.push({ text: s.text.length > 420 ? s.text.slice(0, 417) + "…" : s.text, source: s.source, page: s.page });
      }
    }
    return { field: f.field, label: f.label, passages };
  });
}

/** Dates mentioned in text, for the "important deadlines" view. */
export function findDates(text: string): string[] {
  const re = /\b(\d{1,2}(?:st|nd|rd|th)?[\s\-/.](?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s\-/.,]+\d{4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})\b/gi;
  return [...new Set(text.match(re) ?? [])].slice(0, 20);
}
