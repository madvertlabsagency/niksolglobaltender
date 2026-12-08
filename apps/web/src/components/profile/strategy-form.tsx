"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { saveBiddingStrategy } from "@/lib/actions/profile";

export type StrategyValue = { home_direct: boolean; foreign_prime_requires_jv: boolean; subcontracting_open: boolean; supply_open: boolean; notes?: string };

const OPTIONS: [keyof Omit<StrategyValue, "notes">, string, string][] = [
  ["home_direct", "Bid directly in our home country", "In the headquarters country NIKSOL bids alone on any solar work, whatever the size. No JV is suggested there."],
  ["foreign_prime_requires_jv", "Abroad, a main-contractor bid needs a JV partner", "Outside the home country NIKSOL bids as main contractor only with a local JV partner."],
  ["subcontracting_open", "Work as a subcontractor", "Show leads where NIKSOL can subcontract to the firm that wins, at home or abroad, without a JV."],
  ["supply_open", "Bid supply-only packages", "Show equipment supply tenders (modules, inverters, batteries, lighting, pumps)."],
];

export function StrategyForm({ value, hq, canEdit }: { value: StrategyValue; hq: string | null; canEdit: boolean }) {
  const [v, setV] = useState(value);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      {!hq ? <p className="text-xs text-amber-700 dark:text-amber-300">Set the headquarters country under Company facts so “home country” has a meaning.</p> : null}
      <div className="grid gap-2 sm:grid-cols-2">
        {OPTIONS.map(([k, label, help]) => (
          <label key={k} className={`flex cursor-pointer gap-3 rounded-xl border p-3 transition ${v[k] ? "border-emerald-500/50 bg-emerald-500/5" : "border-border"}`}>
            <input type="checkbox" className="mt-1 size-4 accent-emerald-600" checked={v[k]} disabled={!canEdit} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />
            <span><span className="block text-sm font-semibold">{label}{k === "home_direct" && hq ? ` (${hq})` : ""}</span><span className="block text-xs text-muted">{help}</span></span>
          </label>
        ))}
      </div>
      <Textarea placeholder="Notes for the team, e.g. preferred JV partner profile" value={v.notes ?? ""} disabled={!canEdit} onChange={(e) => setV({ ...v, notes: e.target.value })} rows={2} />
      {canEdit ? (
        <Button disabled={pending} onClick={() => start(async () => {
          const r = await saveBiddingStrategy(v);
          if (r.ok) toast.success(r.message); else toast.error(r.error);
        })}>{pending ? "Saving and re-scoring…" : "Save bidding strategy"}</Button>
      ) : null}
    </div>
  );
}
