"use client";

import Link from "next/link";
import { useState } from "react";
import { Bell, Menu, Moon, Search, Sun, LogOut } from "lucide-react";
import { useTheme } from "next-themes";
import { Sidebar } from "./sidebar";
import { Splash } from "./splash";
import { BottomNav } from "./bottom-nav";
import { InstallApp } from "./install-app";
import type { NavSection } from "./nav";

type Props = {
  sections: NavSection[];
  orgName: string;
  orgs: { id: string; name: string }[];
  currentOrgId: string;
  userLabel: string;
  roleLabel: string;
  unread: number;
  switchOrg: (formData: FormData) => Promise<void>;
  signOut: () => Promise<void>;
  banner?: React.ReactNode;
  children: React.ReactNode;
};

export function AppShell({ sections, orgName, orgs, currentOrgId, userLabel, roleLabel, unread, switchOrg, signOut, banner, children }: Props) {
  const [open, setOpen] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <div className="min-h-screen">
      <Splash />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <Sidebar sections={sections} open={open} onClose={() => setOpen(false)} orgName={orgName} />
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 ni-glass border-b border-border/70 px-4 shadow-[0_6px_24px_-18px_rgba(31,95,224,.5)]">
          <button className="rounded p-1.5 hover:bg-surface-2 lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation"><Menu className="size-5" /></button>
          <form action="/tenders" className="relative max-w-xl flex-1" role="search">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input name="q" type="search" placeholder="Search tenders: solar AND (EPC OR inverter) -street, &quot;exact phrase&quot;" aria-label="Search tenders"
              className="h-9 w-full rounded-md border border-border bg-surface-2 pl-8 pr-3 text-sm placeholder:text-muted focus:border-accent focus:outline-none" />
          </form>
          <div className="ml-auto flex items-center gap-1">
            <InstallApp />
            {orgs.length > 1 ? (
              <form action={switchOrg}>
                <select name="org" defaultValue={currentOrgId} onChange={(e) => e.currentTarget.form?.requestSubmit()} aria-label="Switch organization"
                  className="h-8 rounded-md border border-border bg-surface px-2 text-xs">
                  {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </form>
            ) : null}
            <button className="hidden rounded-md p-2 hover:bg-surface-2 sm:block" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} aria-label="Toggle colour theme">
              {resolvedTheme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
            <Link href="/notifications" className="relative rounded-md p-2 hover:bg-surface-2" aria-label={`Notifications, ${unread} unread`}>
              <Bell className="size-4" />
              {unread > 0 ? <span className="tabular absolute right-0.5 top-0.5 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-bold leading-4 text-accent-fg">{unread > 99 ? "99+" : unread}</span> : null}
            </Link>
            <div className="ml-2 hidden text-right leading-tight sm:block">
              <p className="max-w-48 truncate text-xs font-semibold">{userLabel}</p>
              <p className="text-[11px] text-muted">{roleLabel}</p>
            </div>
            <form action={signOut}>
              <button className="rounded-md p-2 hover:bg-surface-2" aria-label="Sign out" title="Sign out"><LogOut className="size-4" /></button>
            </form>
          </div>
        </header>
        {banner}
        <main id="main" className="mx-auto max-w-[1600px] px-3 pb-24 pt-4 sm:px-4 sm:py-6 lg:px-6 lg:pb-6">{children}</main>
      </div>
      <BottomNav onMenu={() => setOpen(true)} />
    </div>
  );
}
