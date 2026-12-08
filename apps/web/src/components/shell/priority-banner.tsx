"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Flame, X } from "lucide-react";

type Item = { id: string; title: string; deadline_at: string | null; total_score: number | null; relevance_score: number | null; country_name: string | null; country_code: string };

export function PriorityBanner({ items, activeCount, now }: { items: Item[]; activeCount: number; now: string }) {
  const [hidden, setHidden] = useState(false);
  const [i, setI] = useState(0);
  useEffect(() => { setHidden(sessionStorage.getItem("ni_banner") === items[0]?.id); }, [items]);
  useEffect(() => {
    if (items.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % items.length), 7000);
    return () => clearInterval(t);
  }, [items.length]);
  if (!items.length || hidden) return null;
  const it = items[i];
  const days = it.deadline_at ? Math.ceil((new Date(it.deadline_at).getTime() - new Date(now).getTime()) / 86400000) : null;
  return (
    <div role="region" aria-label="Top priority opportunity" className="ni-shimmer relative overflow-hidden border-b border-amber-500/30 bg-[linear-gradient(90deg,#081826,#102a3b_40%,#1b3a2c_60%,#081826)] text-white">
      <div className="mx-auto flex max-w-[1600px] items-center gap-3 px-4 py-2 text-sm lg:px-6">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-gradient-to-r from-amber-400 to-orange-500 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider shadow-[0_2px_10px_-2px_rgba(249,115,22,.7)]">
          <Flame className="size-3.5" /> Top priority
        </span>
        <span className={`fi fi-${it.country_code.trim().toLowerCase()} shrink-0 rounded-[2px]`} aria-hidden />
        <Link href={`/tenders/${it.id}`} className="min-w-0 flex-1 truncate font-semibold hover:underline" title={it.title}>{it.title}</Link>
        <span className="hidden shrink-0 text-xs text-slate-300 md:inline">
          {it.total_score !== null ? `Match ${Math.round(it.total_score)}/100` : `Relevance ${Math.round(it.relevance_score ?? 0)}`}
          {days !== null ? ` · closes in ${days} day${days === 1 ? "" : "s"}` : ""}
        </span>
        <Link href="/tenders?country=PK&status=upcoming,published,open,amended,closing_soon&sort=score" className="hidden shrink-0 text-xs font-semibold text-amber-300 hover:underline lg:inline">
          {activeCount} active in {it.country_name ?? "Pakistan"} →
        </Link>
        <button onClick={() => { sessionStorage.setItem("ni_banner", items[0].id); setHidden(true); }} className="shrink-0 rounded p-1 text-slate-400 hover:text-white" aria-label="Dismiss headline"><X className="size-4" /></button>
      </div>
    </div>
  );
}
