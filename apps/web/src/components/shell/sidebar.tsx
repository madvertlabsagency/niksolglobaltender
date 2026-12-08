"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { InstallApp } from "./install-app";
import { ChevronDown, Globe2, Handshake, LayoutDashboard, Settings, Sparkles, Target, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { NavSection } from "./nav";
import { Wordmark } from "./wordmark";

const ICONS = { LayoutDashboard, Globe2, Target, Handshake, Sparkles, Settings } as const;

function isActive(pathname: string, href: string) {
  if (href === "/dashboard" || href === "/opportunities") return pathname === href;
  return pathname === href || pathname.startsWith(href + "/");
}

export function Sidebar({ sections, open, onClose, orgName }: { sections: NavSection[]; open: boolean; onClose: () => void; orgName: string }) {
  const pathname = usePathname();
  const activeSection = sections.find((s) => s.items.some((i) => isActive(pathname, i.href)))?.key;
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => (activeSection ? { [activeSection]: true } : { command: true }));
  useEffect(() => {
    if (activeSection) setExpanded((e) => (e[activeSection] ? e : { ...e, [activeSection]: true }));
  }, [activeSection]);
  useEffect(() => onClose(), [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div className={cn("fixed inset-0 z-30 bg-black/40 lg:hidden", open ? "block" : "hidden")} onClick={onClose} aria-hidden />
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 ni-gloss-dark flex w-64 flex-col text-slate-300 transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
        aria-label="Main navigation"
      >
        <div className="flex h-14 items-center justify-between border-b border-white/5 px-4">
          <Link href="/dashboard" aria-label="NIKSOL Intelligence home"><Wordmark /></Link>
          <button className="rounded p-1 text-slate-400 hover:text-white lg:hidden" onClick={onClose} aria-label="Close navigation"><X className="size-5" /></button>
        </div>
        <nav className="scrollbar-thin flex-1 overflow-y-auto px-2 py-3">
          {sections.map((s) => {
            const Icon = ICONS[s.icon as keyof typeof ICONS] ?? LayoutDashboard;
            const isOpen = !!expanded[s.key];
            return (
              <div key={s.key} className="mb-1">
                <button
                  type="button"
                  onClick={() => setExpanded((e) => ({ ...e, [s.key]: !e[s.key] }))}
                  aria-expanded={isOpen}
                  className={cn("flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-semibold hover:bg-white/5 hover:text-white", s.key === activeSection ? "text-white" : "")}
                >
                  <Icon className={cn("size-4", s.key === activeSection ? "text-emerald-400" : "text-slate-400")} />
                  <span className="flex-1 text-left">{s.label}</span>
                  <ChevronDown className={cn("size-3.5 text-slate-500 transition-transform", isOpen ? "rotate-180" : "")} />
                </button>
                {isOpen ? (
                  <ul className="mb-2 ml-[18px] mt-0.5 border-l border-white/10 pl-2">
                    {s.items.map((i) => {
                      const active = isActive(pathname, i.href);
                      return (
                        <li key={i.href}>
                          <Link
                            href={i.href}
                            aria-current={active ? "page" : undefined}
                            className={cn("block rounded px-2.5 py-1.5 text-[12.5px] hover:bg-white/5 hover:text-white", active ? "bg-emerald-500/10 font-semibold text-emerald-300" : "text-slate-400")}
                          >
                            {i.label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </nav>
        <div className="px-3 pb-2 lg:hidden"><InstallApp variant="menu" /></div>
        <div className="border-t border-white/5 px-4 py-3 text-[11px] text-slate-500">
          <p className="truncate font-semibold text-slate-300">{orgName}</p>
          <p>Engineered by MADVERT LABS</p>
        </div>
      </aside>
    </>
  );
}
