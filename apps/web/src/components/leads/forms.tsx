"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { addPrivateTender } from "@/lib/actions/leads";

const formToObj = (fd: FormData) => Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]));

export function PrivateTenderForm() {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form className="grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2" action={(fd) => start(async () => {
      const r = await addPrivateTender(formToObj(fd));
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(r.message);
      if (r.id) router.push(`/tenders/${r.id}`);
    })}>
      <h2 className="text-sm font-semibold sm:col-span-2">Add a private tender</h2>
      <Field label="Tender title (as advertised)" htmlFor="pt-title" className="sm:col-span-2"><Input id="pt-title" name="title" required placeholder="Supply & installation of 250 kW rooftop solar system" /></Field>
      <Field label="Buyer" htmlFor="pt-buyer"><Input id="pt-buyer" name="buyer" required placeholder="Ziauddin University" /></Field>
      <Field label="City" htmlFor="pt-city"><Input id="pt-city" name="city" placeholder="Karachi" /></Field>
      <Field label="Closing date and time (Pakistan time)" htmlFor="pt-deadline"><Input id="pt-deadline" name="deadline" type="datetime-local" required /></Field>
      <Field label="Estimated value (PKR, optional)" htmlFor="pt-value"><Input id="pt-value" name="value" inputMode="numeric" placeholder="25,000,000" /></Field>
      <Field label="Where was it seen?" htmlFor="pt-note" hint="Newspaper and date, website, or invitation letter"><Input id="pt-note" name="sourceNote" required placeholder="Dawn, 7 Dec 2026, page 9" /></Field>
      <Field label="Link (optional)" htmlFor="pt-url"><Input id="pt-url" name="sourceUrl" type="url" placeholder="https://…" /></Field>
      <Field label="Scope / requirements (optional)" htmlFor="pt-details" className="sm:col-span-2"><Textarea id="pt-details" name="details" rows={3} /></Field>
      <div className="sm:col-span-2"><Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add private tender"}</Button></div>
    </form>
  );
}

