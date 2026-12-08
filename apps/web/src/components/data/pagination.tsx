import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatNumber } from "@/lib/utils";

export function Pagination({ page, pageSize, total, params, basePath }: { page: number; pageSize: number; total: number; params: Record<string, string | undefined>; basePath: string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const href = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== "page") q.set(k, v);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 border-t border-border px-3 py-2 text-xs text-muted">
      <span className="tabular">{formatNumber(from)}–{formatNumber(to)} of {formatNumber(total)}</span>
      <div className="flex items-center gap-1">
        {page > 1 ? <Link className="inline-flex h-7 items-center rounded border border-border px-2 hover:bg-surface-2" href={href(page - 1)}><ChevronLeft className="size-3.5" /> Prev</Link> : null}
        <span className="tabular px-2">Page {page} / {formatNumber(pages)}</span>
        {page < pages ? <Link className="inline-flex h-7 items-center rounded border border-border px-2 hover:bg-surface-2" href={href(page + 1)}>Next <ChevronRight className="size-3.5" /></Link> : null}
      </div>
    </nav>
  );
}
