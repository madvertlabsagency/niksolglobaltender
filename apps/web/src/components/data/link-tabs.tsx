import Link from "next/link";
import { cn } from "@/lib/utils";

export function LinkTabs({ tabs, active }: { tabs: { href: string; label: string; key: string; count?: number }[]; active: string }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto border-b border-border" role="tablist">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} role="tab" aria-selected={t.key === active}
          className={cn("-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold", t.key === active ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg")}>
          {t.label}{t.count !== undefined ? <span className="tabular ml-1.5 text-xs text-muted">{t.count}</span> : null}
        </Link>
      ))}
    </div>
  );
}
