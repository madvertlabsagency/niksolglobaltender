"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { KanbanSquare, LayoutDashboard, Menu, Search, Target } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard, match: (p: string) => p.startsWith("/dashboard") },
  { href: "/tenders", label: "Tenders", icon: Search, match: (p: string) => p.startsWith("/tenders") },
  { href: "/opportunities", label: "Matches", icon: Target, match: (p: string) => p.startsWith("/opportunities") && !p.startsWith("/opportunities/applications") },
  { href: "/opportunities/applications", label: "Pipeline", icon: KanbanSquare, match: (p: string) => p.startsWith("/opportunities/applications") },
];

/** App-style tab bar on phones; the full menu stays in the drawer. */
export function BottomNav({ onMenu }: { onMenu: () => void }) {
  const path = usePathname() ?? "";
  return (
    <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <ul className="grid grid-cols-5">
        {TABS.map((t) => {
          const active = t.match(path);
          return (
            <li key={t.href}>
              <Link href={t.href} aria-current={active ? "page" : undefined}
                className={cn("flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-semibold", active ? "text-emerald-600 dark:text-emerald-400" : "text-muted")}>
                <t.icon className="size-5" />{t.label}
              </Link>
            </li>
          );
        })}
        <li>
          <button type="button" onClick={onMenu} className="flex w-full flex-col items-center gap-0.5 py-2 text-[10.5px] font-semibold text-muted">
            <Menu className="size-5" />More
          </button>
        </li>
      </ul>
    </nav>
  );
}
