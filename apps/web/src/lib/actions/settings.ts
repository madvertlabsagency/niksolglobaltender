"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "../db";
import { audit } from "../audit";
import { actionContext, fail, type ActionResult } from "./context";

const WhatsApp = z.object({
  number: z.string().trim().refine((v) => v === "" || /^\+?[\d\s()-]{8,20}$/.test(v), "Enter an international number such as +92 300 1234567"),
  message: z.string().trim().min(1, "Enter a default message").max(300),
  email: z.string().trim().refine((v) => v === "" || z.string().email().safeParse(v).success, "Enter a valid email address or leave it empty").optional().default(""),
});

export async function saveWhatsAppSetting(input: { number: string; message: string; email?: string }): Promise<ActionResult> {
  try {
    const ctx = await actionContext("settings.manage");
    const parsed = WhatsApp.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
    await withUser(ctx.userId, (tx) => tx`
      insert into public.application_settings (organization_id, key, value, description, updated_by)
      values (${ctx.orgId}, 'sharing.whatsapp', ${parsed.data as never}, 'WhatsApp click-to-chat number and message for tender sharing', ${ctx.userId})
      on conflict (coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), key)
      do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`);
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: "settings.whatsapp_updated", entityType: "application_setting" });
    revalidatePath("/", "layout");
    return { ok: true, message: "WhatsApp sharing settings saved" };
  } catch (e) {
    return fail(e);
  }
}
