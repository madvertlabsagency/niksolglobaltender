/**
 * Practical playbooks per route. General business-development practice, not
 * facts about any specific tender: each step tells the team what to check.
 */
export type Route = "direct_bid" | "jv" | "subcontract" | "supply";

export const PLAYBOOKS: Record<Route, { title: string; steps: string[] }> = {
  direct_bid: {
    title: "Direct bid playbook",
    steps: [
      "Download the full bid documents from the official source and run the eligibility check against them.",
      "Confirm the mandatory items early: registration or licence category required by the buyer (in Pakistan, check the PEC licence category for works), bid security amount and form, turnover and similar-experience thresholds.",
      "Attend the pre-bid meeting or site visit if one is listed, and send clarification questions before the cut-off date.",
      "Price the bill of quantities with written supplier quotes for modules, inverters and balance of system; keep a margin for exchange-rate movement.",
      "Move the tender to “Preparing” in the application pipeline, assign an owner and set a reminder five days before the deadline.",
    ],
  },
  jv: {
    title: "Joint venture playbook",
    steps: [
      "Check the tender's JV rules: lead-partner minimum share, joint and several liability, and whether each partner must meet part of the experience criteria.",
      "Shortlist local partners from firms that have won similar contracts in this country (see the awards and contractors pages) and that cover what NIKSOL lacks: local registration, references, turnover.",
      "Agree roles in writing before pricing. A typical split is NIKSOL on solar design, EPC supervision and commissioning, the partner on local registration, civil works and client relations.",
      "Sign a JV memorandum or teaming agreement covering share, liability, bid costs and exclusivity before submitting.",
      "If no suitable partner is found in time, switch to the subcontracting route instead of bidding alone.",
    ],
  },
  subcontract: {
    title: "Subcontracting playbook",
    steps: [
      "Identify the firms likely to bid (or the firm that won, for awards) and the contact for procurement or project management on their official website.",
      "Prepare a one-page capability statement for this scope: the packages NIKSOL can deliver (solar design, installation, testing and commissioning, O&M), team size, and verified reference projects.",
      "Offer specific packages with indicative timelines, not a general introduction. Primes engage subcontractors early in delivery, so contact them soon after award.",
      "Check the contract's subcontracting rules: client approval of subcontractors, local-content requirements and limits on the subcontracted share.",
      "Track every approach in the CRM pipeline. Outreach messages stay drafts until a manager approves them.",
    ],
  },
  supply: {
    title: "Supply playbook",
    steps: [
      "Confirm the technical specifications and quantities, and which brands or tiers are acceptable.",
      "Get written quotes and, where required, manufacturer authorisation letters from suppliers before pricing.",
      "Check delivery terms (Incoterms, delivery point and schedule), warranty periods and any local-content rules.",
      "Confirm the bid security and performance security forms the buyer accepts.",
    ],
  },
};
