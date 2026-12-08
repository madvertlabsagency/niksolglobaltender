"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { saveWhatsAppSetting } from "@/lib/actions/settings";

export function WhatsAppForm({ value, canEdit }: { value: { number: string; message: string; email?: string }; canEdit: boolean }) {
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-4 sm:grid-cols-2" action={(fd) => start(async () => {
      const r = await saveWhatsAppSetting({ number: String(fd.get("number") ?? ""), message: String(fd.get("message") ?? ""), email: String(fd.get("email") ?? "") });
      if (r.ok) toast.success(r.message); else toast.error(r.error);
    })}>
      <div>
        <Label htmlFor="wa-number">Team WhatsApp number</Label>
        <Input id="wa-number" name="number" defaultValue={value.number} placeholder="+92 300 1234567" disabled={!canEdit} />
        <p className="mt-1 text-xs text-muted">Leave empty to let each user choose the recipient in WhatsApp.</p>
      </div>
      <div>
        <Label htmlFor="wa-message">Default message</Label>
        <Input id="wa-message" name="message" defaultValue={value.message} disabled={!canEdit} />
        <p className="mt-1 text-xs text-muted">The tender title, deadline and link are added after it.</p>
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="wa-email">NIKSOL email for tenders</Label>
        <Input id="wa-email" name="email" type="email" defaultValue={value.email ?? ""} placeholder="tenders@niksolenergy.com" disabled={!canEdit} />
        <p className="mt-1 text-xs text-muted">"Email to NIKSOL" on a tender opens a ready-to-send email with its details to this address.</p>
      </div>
      {canEdit ? <div className="sm:col-span-2"><Button type="submit" variant="whatsapp" disabled={pending}>{pending ? "Saving…" : "Save WhatsApp settings"}</Button></div> : null}
    </form>
  );
}
