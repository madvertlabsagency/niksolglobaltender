"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { addMember } from "@/lib/actions/members";
import { ORG_ROLES, ROLE_LABELS } from "@/lib/rbac";

export function AddMemberForm() {
  const [pending, start] = useTransition();
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <h2 className="mb-3 text-sm font-semibold">Add a teammate</h2>
      <form className="grid gap-3 sm:grid-cols-4 sm:items-end" action={(fd) => start(async () => {
        const email = String(fd.get("email") ?? "");
        let r;
        try {
          r = await addMember({ email, fullName: String(fd.get("fullName") ?? ""), role: String(fd.get("role") ?? "viewer") });
        } catch {
          toast.error("The app was updated since this page opened. Reloading, please try again.");
          setTimeout(() => window.location.reload(), 1500);
          return;
        }
        if (!r.ok) { toast.error(r.error); return; }
        toast.success(r.message);
        setCreated(r.password ? { email, password: r.password } : null);
      })}>
        <div><Label htmlFor="m-name">Full name</Label><Input id="m-name" name="fullName" required /></div>
        <div><Label htmlFor="m-email">Email</Label><Input id="m-email" name="email" type="email" required /></div>
        <div>
          <Label htmlFor="m-role">Role</Label>
          <select id="m-role" name="role" defaultValue="procurement_analyst" className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm">
            {ORG_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </div>
        <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add user"}</Button>
      </form>
      {created ? (
        <div className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">
          Login created. Send these to the teammate privately; the password is shown only once:
          <div className="mt-2 font-mono">Email: {created.email}<br />Password: {created.password}</div>
          <p className="mt-2 text-xs">Login page: {typeof window !== "undefined" ? window.location.origin : ""}/login</p>
        </div>
      ) : null}
    </div>
  );
}
