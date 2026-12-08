"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Bell, Bookmark, BriefcaseBusiness, ClipboardCheck, ExternalLink, Eye, FileSearch, ListChecks, UserPlus, Users, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addToWatchlist, assignOpportunity, createDealFromRecord, setDeadlineReminder, setOpportunityStatus } from "@/lib/actions/opportunity";

type Member = { id: string; label: string };

export function OpportunityActionBar({ kind, id, status, assignedTo, members, canWrite, sourceUrl, hasDeadline, onEligibility }: {
  kind: "tender" | "award"; id: string; status: string | null; assignedTo: string | null; members: Member[]; canWrite: boolean; sourceUrl: string | null; hasDeadline?: boolean;
  onEligibility?: () => Promise<{ ok: boolean; message?: string; error?: string }>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [showAssign, setShowAssign] = useState(false);
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string; id?: string }>, after?: (r: { id?: string }) => void) =>
    start(async () => {
      const r = await fn();
      if (r.ok) { toast.success(r.message ?? "Done"); after?.(r); router.refresh(); } else toast.error(r.error ?? "Failed");
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canWrite ? (
        <>
          {status === "saved" || status === "pursuing" ? (
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => setOpportunityStatus(kind, id, "reviewed"))}><Bookmark className="fill-current" /> Saved</Button>
          ) : (
            <Button size="sm" disabled={pending} onClick={() => run(() => setOpportunityStatus(kind, id, "saved"))}><Bookmark /> Save opportunity</Button>
          )}
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => addToWatchlist(kind, [id]))}><Eye /> Watchlist</Button>
          <div className="relative">
            <Button size="sm" variant="secondary" onClick={() => setShowAssign((v) => !v)} aria-expanded={showAssign}><UserPlus /> {assignedTo ? "Reassign" : "Assign"}</Button>
            {showAssign ? (
              <div className="absolute z-20 mt-1 w-60 rounded-card border border-border bg-surface p-1 shadow-lg" role="menu">
                {members.map((m) => (
                  <button key={m.id} role="menuitem" className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-surface-2" onClick={() => { setShowAssign(false); run(() => assignOpportunity(kind, id, m.id)); }}>
                    {m.label}{m.id === assignedTo ? " ✓" : ""}
                  </button>
                ))}
                {assignedTo ? <button className="block w-full rounded px-2 py-1.5 text-left text-sm text-muted hover:bg-surface-2" onClick={() => { setShowAssign(false); run(() => assignOpportunity(kind, id, null)); }}>Unassign</button> : null}
              </div>
            ) : null}
          </div>
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => createDealFromRecord(kind, id), (r) => r.id && router.push(`/bd/pipeline/${r.id}`))}><BriefcaseBusiness /> Create CRM deal</Button>
          {kind === "tender" ? (
            <>
              {onEligibility ? <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(onEligibility)}><ClipboardCheck /> Run eligibility</Button> : null}
              <Button size="sm" variant="secondary" asChild><Link href={`/tools/documents?tender=${id}`}><FileSearch /> Analyze documents</Link></Button>
              <Button size="sm" variant="secondary" asChild><Link href={`/tools/bid-advisor?tender=${id}`}><ListChecks /> Bid checklist</Link></Button>
              {hasDeadline ? <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => setDeadlineReminder(id, 3))}><Bell /> Remind 3 days before</Button> : null}
            </>
          ) : null}
          <Button size="sm" variant="secondary" asChild><Link href={`/bd/partners?${kind}=${id}`}><Users /> Find partners</Link></Button>
          {status !== "dismissed" ? <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setOpportunityStatus(kind, id, "dismissed"))}><XCircle /> Dismiss</Button> : null}
        </>
      ) : null}
      {sourceUrl ? <Button size="sm" variant="secondary" asChild><a href={sourceUrl} target="_blank" rel="noopener noreferrer nofollow"><ExternalLink /> Official source</a></Button> : null}
    </div>
  );
}
