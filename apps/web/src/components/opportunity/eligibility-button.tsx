"use client";
import { OpportunityActionBar } from "./action-bar";
import { runEligibility } from "@/lib/actions/eligibility";

/** Tender variant of the action bar with the eligibility runner bound. */
export function TenderActionBar(props: Omit<Parameters<typeof OpportunityActionBar>[0], "onEligibility" | "kind">) {
  return <OpportunityActionBar {...props} kind="tender" onEligibility={() => runEligibility(props.id)} />;
}
