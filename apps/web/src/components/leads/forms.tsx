"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { addLead, addPrivateTender, setLeadStatus, submitQuoteRequest } from "@/lib/actions/leads";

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

function LeadFields({ manual }: { manual?: boolean }) {
  return (
    <>
      <Field label="Name" htmlFor="l-name"><Input id="l-name" name="fullName" required autoComplete="name" /></Field>
      <Field label="Phone / WhatsApp" htmlFor="l-phone"><Input id="l-phone" name="phone" required inputMode="tel" autoComplete="tel" placeholder="0300 1234567" /></Field>
      <Field label="City" htmlFor="l-city"><Input id="l-city" name="city" placeholder="Karachi" /></Field>
      <Field label="Area" htmlFor="l-area"><Input id="l-area" name="area" placeholder="DHA Phase 6" /></Field>
      <Field label="Property" htmlFor="l-prop">
        <Select id="l-prop" name="propertyType" defaultValue="home">
          <option value="home">Home</option><option value="shop">Shop</option><option value="office">Office</option>
          <option value="factory">Factory</option><option value="farm">Farm / tube well</option><option value="school">School / hospital</option><option value="other">Other</option>
        </Select>
      </Field>
      <Field label="What do you need?" htmlFor="l-int">
        <Select id="l-int" name="interest" defaultValue="not_sure">
          <option value="not_sure">Not sure, please advise</option><option value="on_grid">On-grid solar</option><option value="net_metering">Solar with net metering</option>
          <option value="hybrid">Hybrid (solar + batteries)</option><option value="off_grid">Off-grid</option><option value="battery_only">Batteries / backup</option><option value="solar_pump">Solar water pump</option>
        </Select>
      </Field>
      <Field label="Monthly electricity bill (PKR)" htmlFor="l-bill"><Input id="l-bill" name="monthlyBill" inputMode="numeric" placeholder="35,000" /></Field>
      <Field label="System size if known (kW)" htmlFor="l-size"><Input id="l-size" name="systemSize" inputMode="decimal" placeholder="10" /></Field>
      <Field label="Email (optional)" htmlFor="l-email"><Input id="l-email" name="email" type="email" autoComplete="email" /></Field>
      {manual ? (
        <Field label="Came through" htmlFor="l-ch">
          <Select id="l-ch" name="channel" defaultValue="whatsapp">
            <option value="whatsapp">WhatsApp</option><option value="facebook">Facebook</option><option value="instagram">Instagram</option>
            <option value="phone">Phone call</option><option value="referral">Referral</option><option value="walk_in">Walk-in</option><option value="other">Other</option>
          </Select>
        </Field>
      ) : null}
      <Field label={manual ? "What they asked" : "Anything else?"} htmlFor="l-msg" className="sm:col-span-2"><Textarea id="l-msg" name="message" rows={3} /></Field>
      {manual ? <Field label="Internal notes" htmlFor="l-notes" className="sm:col-span-2"><Textarea id="l-notes" name="notes" rows={2} /></Field> : null}
    </>
  );
}

export function QuoteRequestForm() {
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  if (done) return <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-6 text-emerald-900">Thank you! The NIKSOL team will contact you shortly.</div>;
  return (
    <form className="grid gap-3 sm:grid-cols-2" action={(fd) => start(async () => {
      const r = await submitQuoteRequest(formToObj(fd));
      if (!r.ok) { toast.error(r.error); return; }
      setDone(true);
    })}>
      <LeadFields />
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="consent" required className="mt-1" />
        <span>NIKSOL Energy may contact me by phone or WhatsApp about this request. My details are used only for this.</span>
      </label>
      <div className="sm:col-span-2"><Button type="submit" size="lg" disabled={pending}>{pending ? "Sending…" : "Get my free solar quote"}</Button></div>
    </form>
  );
}

export function ManualLeadForm() {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  if (!open) return <Button onClick={() => setOpen(true)}>Add lead</Button>;
  return (
    <form className="grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2" action={(fd) => start(async () => {
      const r = await addLead(formToObj(fd));
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(r.message); setOpen(false);
    })}>
      <h2 className="text-sm font-semibold sm:col-span-2">Add a lead who contacted NIKSOL</h2>
      <LeadFields manual />
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save lead"}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

export const LEAD_STATUSES: [string, string][] = [["new", "New"], ["contacted", "Contacted"], ["site_survey", "Site survey"], ["quoted", "Quoted"], ["won", "Won"], ["lost", "Lost"]];

export function LeadStatusSelect({ id, value }: { id: string; value: string }) {
  const [pending, start] = useTransition();
  return (
    <Select aria-label="Lead status" defaultValue={value} disabled={pending} className="h-8 w-36 text-xs" onChange={(e) => {
      const v = e.target.value;
      start(async () => { const r = await setLeadStatus(id, v); if (r.ok) toast.success(r.message); else toast.error(r.error); });
    }}>
      {LEAD_STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </Select>
  );
}
