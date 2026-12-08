import "server-only";
import type { Tx } from "./db";

export type NotificationInput = {
  orgId: string;
  eventType: string;
  priority?: "low" | "normal" | "high" | "urgent";
  title: string;
  body?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  linkPath?: string | null;
  sourceUrl?: string | null;
  sourcePublishedAt?: Date | string | null;
  ingestedAt?: Date | string | null;
  dedupKey: string;
  userIds?: string[]; // default: every active member whose preferences allow the event
};

/**
 * Fan a notification out to organization members. Duplicate suppression is
 * enforced by the (user_id, dedup_key) unique index, so re-running a pipeline
 * never notifies twice.
 */
export async function notify(tx: Tx, n: NotificationInput): Promise<number> {
  const recipients = n.userIds ?? (await tx`
    select m.user_id from public.organization_members m
    where m.organization_id = ${n.orgId} and m.status = 'active'
      and not exists (
        select 1 from public.notification_preferences p
        where p.user_id = m.user_id and p.organization_id = ${n.orgId} and p.channel = 'in_app'
          and (p.enabled = false or p.frequency = 'off' or (p.event_types is not null and cardinality(p.event_types) > 0 and not (${n.eventType} = any(p.event_types))))
      )`).map((r) => r.user_id as string);
  if (!recipients.length) return 0;
  const rows = await tx`
    insert into public.notifications (organization_id, user_id, event_type, priority, title, body, entity_type, entity_id, link_path, source_url,
      source_published_at, ingested_at, dedup_key, email_status)
    select ${n.orgId}, u, ${n.eventType}, ${n.priority ?? "normal"}, ${n.title.slice(0, 300)}, ${n.body?.slice(0, 2000) ?? null}, ${n.entityType ?? null},
      ${n.entityId ?? null}, ${n.linkPath ?? null}, ${n.sourceUrl ?? null}, ${n.sourcePublishedAt ?? null}, ${n.ingestedAt ?? null}, ${n.dedupKey}, 'pending'
    from unnest(${recipients}::uuid[]) as u
    on conflict (user_id, dedup_key) do nothing
    returning id`;
  return rows.length;
}
