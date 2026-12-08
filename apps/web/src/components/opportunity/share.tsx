"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Download, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { APPLICATION_STAGES } from "@/lib/applications";
import { setApplicationStage } from "@/lib/actions/applications";
import { cn } from "@/lib/utils";

export function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.6-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.31l-.34-.2-3.57.94.95-3.48-.22-.36a9.4 9.4 0 0 1-1.44-5.02c0-5.2 4.23-9.43 9.44-9.43 2.52 0 4.89.98 6.67 2.77a9.37 9.37 0 0 1 2.76 6.67c0 5.2-4.23 9.43-9.44 9.43m8.03-17.46A11.32 11.32 0 0 0 12.05.7C5.8.7.7 5.8.7 12.04c0 2 .52 3.95 1.52 5.67L.6 23.3l5.73-1.5a11.3 11.3 0 0 0 5.42 1.38h.01c6.25 0 11.34-5.09 11.34-11.34 0-3.03-1.18-5.88-3.32-8.02" />
    </svg>
  );
}

export function whatsappHref(number: string, text: string) {
  return `https://wa.me/${number.replace(/[^\d]/g, "")}?text=${encodeURIComponent(text)}`;
}

export function shareText(o: { title: string; country?: string | null; deadline?: string | null; sourceUrl?: string | null; internalUrl: string; prefix: string; score?: number | null }) {
  return [
    `${o.prefix}: ${o.title}`,
    o.country ? `Country: ${o.country}` : null,
    o.deadline ? `Deadline: ${new Date(o.deadline).toUTCString().slice(0, 22)} UTC` : null,
    o.score !== null && o.score !== undefined ? `NIKSOL match: ${Math.round(o.score)}/100` : null,
    o.sourceUrl ? `Official notice: ${o.sourceUrl}` : null,
    `NIKSOL Intelligence: ${o.internalUrl}`,
  ].filter(Boolean).join("\n");
}

/** Compact icon actions for table rows. */
export function RowShareActions({ id, title, country, deadline, sourceUrl, score, whatsapp, comments }: {
  id: string; title: string; country: string | null; deadline: string | null; sourceUrl: string | null; score: number | null; whatsapp: { number: string; message: string }; comments: number;
}) {
  const text = () => shareText({ title, country, deadline, sourceUrl, score, internalUrl: `${window.location.origin}/tenders/${id}`, prefix: whatsapp.message });
  return (
    <div className="flex items-center gap-1">
      <a href={`/api/tenders/${id}/brief`} className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-fg" title="Download details (PDF)" aria-label={`Download details for ${title}`}><Download className="size-4" /></a>
      <button type="button" onClick={() => window.open(whatsappHref(whatsapp.number, text()), "_blank", "noopener,noreferrer")}
        className="rounded-md p-1.5 text-[#1da851] hover:bg-emerald-500/10" title={whatsapp.number ? `Send on WhatsApp to ${whatsapp.number}` : "Share on WhatsApp"} aria-label={`Send ${title} on WhatsApp`}>
        <WhatsAppIcon className="size-4" />
      </button>
      <a href={`/tenders/${id}#comments`} className="relative rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-fg" title="Comments" aria-label={`${comments} comments`}>
        <MessageSquare className="size-4" />
        {comments ? <span className="tabular absolute -right-0.5 -top-0.5 min-w-3.5 rounded-full bg-blue-600 px-1 text-center text-[9px] font-bold leading-3.5 text-white">{comments}</span> : null}
      </a>
    </div>
  );
}

/** Full-size buttons for the tender page. */
export function TenderShareButtons({ id, title, country, deadline, sourceUrl, score, whatsapp }: {
  id: string; title: string; country: string | null; deadline: string | null; sourceUrl: string | null; score: number | null; whatsapp: { number: string; message: string };
}) {
  return (
    <>
      <Button size="sm" variant="brand" asChild><a href={`/api/tenders/${id}/brief`}><Download /> Download details</a></Button>
      <Button size="sm" variant="whatsapp" onClick={() => window.open(whatsappHref(whatsapp.number, shareText({ title, country, deadline, sourceUrl, score, internalUrl: `${window.location.origin}/tenders/${id}`, prefix: whatsapp.message })), "_blank", "noopener,noreferrer")}>
        <WhatsAppIcon className="size-4" /> Send on WhatsApp{whatsapp.number ? ` (${whatsapp.number})` : ""}
      </Button>
    </>
  );
}

export function StageSelect({ tenderId, status, canWrite, className }: { tenderId: string; status: string | null; canWrite: boolean; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className={cn("inline-flex items-center gap-1.5 text-xs", className)}>
      <span className="font-semibold text-muted">Application pipeline</span>
      <select
        value={status ?? ""} disabled={!canWrite || pending} aria-label="Application pipeline stage"
        onChange={(e) => start(async () => { const r = await setApplicationStage(tenderId, e.target.value); if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error); })}
        className="h-8 rounded-md border border-border bg-gradient-to-b from-surface to-surface-2 px-2 text-xs font-semibold shadow-sm"
      >
        <option value="" disabled>+ Add to pipeline</option>
        {APPLICATION_STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
      </select>
    </label>
  );
}
