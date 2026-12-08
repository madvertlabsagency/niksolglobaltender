import "server-only";
import type { Tx } from "./db";

/** Organization setting with global fallback. */
export async function getSetting<T>(tx: Tx, orgId: string | null, key: string, fallback: T): Promise<T> {
  const rows = await tx`select value from public.application_settings where key = ${key} and (organization_id = ${orgId} or organization_id is null) order by organization_id nulls last limit 1`;
  return rows[0] ? ({ ...(fallback as object), ...(rows[0].value as object) } as T) : fallback;
}

export type WhatsAppSetting = { number: string; message: string; email?: string };
export const WHATSAPP_DEFAULT: WhatsAppSetting = { number: "", message: "This tender looks good", email: "" };

/** wa.me click-to-chat link. The user's own WhatsApp sends it; nothing is sent by the server. */
export function whatsappLink(s: WhatsAppSetting, text: string) {
  const digits = s.number.replace(/[^\d]/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
