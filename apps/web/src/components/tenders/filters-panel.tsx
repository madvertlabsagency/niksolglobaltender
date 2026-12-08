"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Card } from "@/components/ui/card";

/** Filters sit beside results on wide screens and fold away behind a button on phones. */
export function FiltersPanel({ active, children }: { active: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="h-fit xl:sticky xl:top-20">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex w-full items-center justify-between rounded-card border border-border bg-surface px-4 py-3 text-sm font-semibold shadow-sm xl:hidden">
        <span className="flex items-center gap-2"><SlidersHorizontal className="size-4" /> Filters{active ? <span className="rounded-full bg-emerald-600 px-2 text-[11px] text-white">{active}</span> : null}</span>
        <span className="text-xs text-muted">{open ? "Hide" : "Show"}</span>
      </button>
      <Card className={`${open ? "mt-2 block" : "hidden"} p-3 xl:mt-0 xl:block`}>{children}</Card>
    </div>
  );
}
