"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { BookmarkPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select, Field } from "@/components/ui/field";
import { saveSearch } from "@/lib/actions/search";

export function SaveSearchButton({ scope, query }: { scope: "tenders" | "awards" | "contractors"; query: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="relative">
      <Button size="sm" variant="secondary" onClick={() => setOpen((o) => !o)} aria-expanded={open}><BookmarkPlus /> Save search</Button>
      {open ? (
        <form
          className="absolute right-0 z-20 mt-1 w-72 space-y-3 rounded-card border border-border bg-surface p-3 shadow-lg"
          action={(fd) => start(async () => {
            const r = await saveSearch({ name: String(fd.get("name") ?? ""), scope, query, alert: String(fd.get("alert")) as "none" });
            if (r.ok) { toast.success(r.message); setOpen(false); } else toast.error(r.error);
          })}
        >
          <Field label="Name" htmlFor="ss-name"><Input id="ss-name" name="name" required minLength={2} maxLength={120} autoFocus /></Field>
          <Field label="Alerts" htmlFor="ss-alert">
            <Select id="ss-alert" name="alert" defaultValue="daily">
              <option value="none">No alerts</option><option value="immediate">Immediately after ingestion</option>
              <option value="hourly">Hourly digest</option><option value="daily">Daily digest</option><option value="weekly">Weekly digest</option>
            </Select>
          </Field>
          <Button type="submit" size="sm" className="w-full" disabled={pending}>Save</Button>
        </form>
      ) : null}
    </div>
  );
}
