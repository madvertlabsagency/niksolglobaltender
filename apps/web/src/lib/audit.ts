import "server-only";
import { headers } from "next/headers";
import { withSystem } from "./db";

export async function audit(entry: { orgId?: string | null; actorId?: string | null; actorType?: "user" | "system" | "worker"; action: string; entityType?: string; entityId?: string | null; details?: Record<string, unknown> }) {
  let ip: string | null = null;
  let ua: string | null = null;
  try {
    const h = await headers();
    ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
    ua = h.get("user-agent")?.slice(0, 300) ?? null;
  } catch {
    /* outside a request */
  }
  if (ip && !/^[0-9a-f.:]+$/i.test(ip)) ip = null;
  await withSystem((tx) => tx`
    insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, details, ip_address, user_agent)
    values (${entry.orgId ?? null}, ${entry.actorId ?? null}, ${entry.actorType ?? "user"}, ${entry.action}, ${entry.entityType ?? null},
            ${entry.entityId ?? null}, ${tx.json((entry.details ?? {}) as never)}, ${ip}, ${ua})`);
}
