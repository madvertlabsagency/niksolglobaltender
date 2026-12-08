"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, Plus, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { setServiceStatus, toggleService } from "@/lib/actions/profile";
import { cn } from "@/lib/utils";

export type Service = { code: string; name: string; group: string; leads: number; awards: number; status: string | null; evidence: string | null; max_capacity_mw: number | null };

const STATUS = { confirmed: "Verified", claimed_unverified: "Offered · unverified", unknown: "Unknown", not_available: "Not offered" } as Record<string, string>;

export function ServicesPicker({ services, canEdit }: { services: Service[]; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState<string | null>(null);
  const groups = [...new Set(services.map((s) => s.group))];
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) => start(async () => {
    const r = await fn();
    if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error);
  });
  const selected = services.filter((s) => s.status && s.status !== "not_available");
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-card border border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 to-blue-500/5 p-3 text-sm">
        <span className="font-bold">{selected.length} services offered</span>
        <span className="text-muted">·</span>
        <span><strong className="tabular">{selected.reduce((a, s) => a + s.leads, 0)}</strong> open tenders and <strong className="tabular">{selected.reduce((a, s) => a + s.awards, 0)}</strong> recent awards match these services</span>
        <span className="text-xs text-muted">Verified services earn full matching credit; unverified ones earn half.</span>
      </div>
      {groups.map((g) => (
        <div key={g}>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">{g}</p>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {services.filter((s) => s.group === g).map((s) => {
              const on = !!s.status && s.status !== "not_available";
              return (
                <div key={s.code} className={cn("rounded-lg border p-3 transition-all", on ? "border-emerald-500/50 bg-emerald-500/5 shadow-[0_4px_14px_-8px_rgba(22,163,107,.6)]" : "border-border bg-surface hover:border-accent/40")}>
                  <div className="flex items-start gap-2">
                    <button type="button" disabled={!canEdit || pending} onClick={() => run(() => toggleService(s.code, !on))} aria-pressed={on}
                      className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border", on ? "border-emerald-600 bg-gradient-to-b from-emerald-500 to-emerald-700 text-white" : "border-border bg-surface")}
                      aria-label={on ? `Remove ${s.name}` : `Offer ${s.name}`}>
                      {on ? <Check className="size-3.5" /> : <Plus className="size-3 text-muted" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold leading-tight">{s.name}</p>
                      <p className="mt-0.5 text-[11px] text-muted"><span className="tabular font-semibold text-fg">{s.leads}</span> open tenders · <span className="tabular">{s.awards}</span> awards (12 mo)</p>
                      {on ? (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold", s.status === "confirmed" ? "bg-emerald-600 text-white" : "bg-amber-500/15 text-amber-800 dark:text-amber-300")}>
                            {s.status === "confirmed" ? <ShieldCheck className="size-3" /> : null}{STATUS[s.status!]}
                          </span>
                          {canEdit ? <button className="text-[11px] font-semibold text-accent hover:underline" onClick={() => setOpen(open === s.code ? null : s.code)}>{s.status === "confirmed" ? "Edit evidence" : "Verify"}</button> : null}
                        </div>
                      ) : null}
                      {open === s.code ? (
                        <form className="mt-2 space-y-1.5" action={(fd) => run(async () => { const r = await setServiceStatus(s.code, String(fd.get("status")), String(fd.get("evidence") ?? ""), fd.get("mw") ? Number(fd.get("mw")) : null); if (r.ok) setOpen(null); return r; })}>
                          <Select name="status" defaultValue={s.status ?? "claimed_unverified"} className="h-8 text-xs">
                            <option value="confirmed">Verified (evidence on file)</option><option value="claimed_unverified">Offered, not yet verified</option><option value="not_available">Not offered</option>
                          </Select>
                          <Input name="evidence" defaultValue={s.evidence ?? ""} placeholder="Evidence: project, client, document…" className="h-8 text-xs" />
                          <Input name="mw" type="number" step="0.01" min="0" defaultValue={s.max_capacity_mw ?? ""} placeholder="Largest delivered (MW), optional" className="h-8 text-xs" />
                          <Button size="sm" type="submit" disabled={pending}>Save</Button>
                        </form>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
