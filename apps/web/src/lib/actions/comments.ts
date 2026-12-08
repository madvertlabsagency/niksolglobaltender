"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser, withSystem } from "../db";
import { notify } from "../notify";
import { actionContext, fail, type ActionResult } from "./context";

const RELATED = ["tender", "award", "crm_opportunity", "crm_company", "crm_contact", "contractor", "jv_opportunity"] as const;
const LINK: Record<string, (id: string) => string> = {
  tender: (id) => `/tenders/${id}`, award: (id) => `/awards/${id}`, crm_opportunity: (id) => `/bd/pipeline/${id}`, contractor: (id) => `/contractors/${id}`,
  crm_company: (id) => `/bd/companies/${id}`, crm_contact: () => `/bd/contacts`, jv_opportunity: () => `/opportunities/joint-ventures`,
};

/** Mentions are written as @[Display Name](user-uuid) by the composer. */
export async function parseMentions(body: string): Promise<string[]> {
  return [...new Set([...body.matchAll(/@\[[^\]]{1,80}\]\(([0-9a-f-]{36})\)/gi)].map((m) => m[1].toLowerCase()))];
}

export async function addComment(input: { relatedType: string; relatedId: string; body: string; parentId?: string | null }): Promise<ActionResult> {
  try {
    const ctx = await actionContext("write");
    const d = z.object({
      relatedType: z.enum(RELATED), relatedId: z.string().uuid(), body: z.string().trim().min(1).max(5000), parentId: z.string().uuid().nullish(),
    }).parse(input);
    const mentioned = await parseMentions(d.body);
    const res = await withUser(ctx.userId, async (tx) => {
      const valid = mentioned.length
        ? (await tx`select user_id from public.organization_members where organization_id = ${ctx.orgId} and status = 'active' and user_id = any(${mentioned}::uuid[])`).map((r) => r.user_id as string)
        : [];
      const [n] = await tx`insert into public.notes (organization_id, related_type, related_id, body, parent_id, mentions, created_by)
        values (${ctx.orgId}, ${d.relatedType}, ${d.relatedId}, ${d.body}, ${d.parentId ?? null}, ${valid}::uuid[], ${ctx.userId}) returning id`;
      return { id: n.id as string, valid };
    });
    const author = ctx.user.full_name || ctx.user.email;
    const plain = d.body.replace(/@\[([^\]]+)\]\([0-9a-f-]{36}\)/gi, "@$1");
    const link = LINK[d.relatedType]?.(d.relatedId) ?? null;
    await withSystem(async (tx) => {
      const title = d.relatedType === "tender" ? (await tx`select title from public.tenders where id = ${d.relatedId}`)[0]?.title : null;
      const subject = title ? `: ${String(title).slice(0, 120)}` : "";
      const others = res.valid.filter((u) => u !== ctx.userId);
      if (others.length) await notify(tx, { orgId: ctx.orgId, eventType: "mention", priority: "high", title: `${author} mentioned you${subject}`, body: plain.slice(0, 500), entityType: d.relatedType, entityId: d.relatedId, linkPath: link, dedupKey: `mention:${res.id}`, userIds: others });
      // everyone else already in the thread hears about new comments
      const participants = (await tx`select distinct created_by from public.notes where organization_id = ${ctx.orgId} and related_type = ${d.relatedType} and related_id = ${d.relatedId} and created_by is not null`)
        .map((r) => r.created_by as string).filter((u) => u !== ctx.userId && !others.includes(u));
      if (participants.length) await notify(tx, { orgId: ctx.orgId, eventType: "comment", title: `${author} commented${subject}`, body: plain.slice(0, 500), entityType: d.relatedType, entityId: d.relatedId, linkPath: link, dedupKey: `comment:${res.id}`, userIds: participants });
    });
    if (link) revalidatePath(link);
    return { ok: true, message: "Comment posted", id: res.id };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteComment(id: string, path: string): Promise<ActionResult> {
  try {
    const ctx = await actionContext("write");
    const r = await withUser(ctx.userId, (tx) => tx`delete from public.notes where id = ${z.string().uuid().parse(id)} and organization_id = ${ctx.orgId} returning id`);
    if (!r.length) return { ok: false, error: "You can only delete your own comments." };
    if (path.startsWith("/")) revalidatePath(path);
    return { ok: true, message: "Deleted" };
  } catch (e) {
    return fail(e);
  }
}
