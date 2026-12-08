"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser, withSystem } from "../db";
import { notify } from "../notify";
import { audit } from "../audit";
import { APPLICATION_STAGES, stageLabel } from "../applications";
import { actionContext, fail, type ActionResult } from "./context";

const stage = z.enum(APPLICATION_STAGES.map((s) => s.key) as [string, ...string[]]);

export async function setApplicationStage(tenderId: string, status: string, note?: string): Promise<ActionResult> {
  try {
    const ctx = await actionContext("write");
    z.string().uuid().parse(tenderId);
    const st = stage.parse(status);
    const r = await withUser(ctx.userId, async (tx) => {
      const [prev] = await tx`select id, status, owner_id from public.tender_applications where organization_id = ${ctx.orgId} and tender_id = ${tenderId}`;
      const [app] = await tx`
        insert into public.tender_applications (organization_id, tender_id, status, owner_id, created_by, submitted_at, result_at)
        values (${ctx.orgId}, ${tenderId}, ${st}, ${ctx.userId}, ${ctx.userId}, ${st === "submitted" ? new Date() : null}, ${["won", "lost"].includes(st) ? new Date() : null})
        on conflict (organization_id, tender_id) do update set status = excluded.status,
          submitted_at = coalesce(public.tender_applications.submitted_at, excluded.submitted_at),
          result_at = coalesce(excluded.result_at, public.tender_applications.result_at)
        returning id, owner_id`;
      if (prev?.status !== st) await tx`insert into public.tender_application_events (organization_id, application_id, from_status, to_status, note, actor_id)
        values (${ctx.orgId}, ${app.id}, ${prev?.status ?? null}, ${st}, ${note?.slice(0, 2000) ?? null}, ${ctx.userId})`;
      // keep the match status in step so the opportunity shows as pursued
      if (["preparing", "internal_review", "submitted", "waiting_result"].includes(st))
        await tx`update public.opportunity_matches set user_status = 'pursuing' where organization_id = ${ctx.orgId} and tender_id = ${tenderId}`;
      return { id: app.id as string, owner: app.owner_id as string | null, changed: prev?.status !== st };
    });
    if (r.changed) {
      await withSystem(async (tx) => {
        const [t] = await tx`select title from public.tenders where id = ${tenderId}`;
        const team = (await tx`select user_id from public.organization_members where organization_id = ${ctx.orgId} and status = 'active' and role in ('org_admin', 'bd_manager') and user_id <> ${ctx.userId}`).map((x) => x.user_id as string);
        if (r.owner && r.owner !== ctx.userId && !team.includes(r.owner)) team.push(r.owner);
        if (team.length) await notify(tx, { orgId: ctx.orgId, eventType: "application_update", priority: ["won", "submitted"].includes(st) ? "high" : "normal",
          title: `${stageLabel(st)}: ${String(t?.title ?? "tender").slice(0, 150)}`, body: `${ctx.user.full_name || ctx.user.email} moved this tender to “${stageLabel(st)}”.`,
          entityType: "tender", entityId: tenderId, linkPath: `/tenders/${tenderId}`, dedupKey: `app:${r.id}:${st}:${Date.now()}`, userIds: team });
      });
    }
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: "application.stage", entityType: "tender", entityId: tenderId, details: { status: st } });
    revalidatePath(`/tenders/${tenderId}`);
    revalidatePath("/opportunities/applications");
    return { ok: true, message: `Pipeline: ${stageLabel(st)}`, id: r.id };
  } catch (e) {
    return fail(e);
  }
}

export async function removeApplication(tenderId: string): Promise<ActionResult> {
  try {
    const ctx = await actionContext("delete");
    await withUser(ctx.userId, (tx) => tx`delete from public.tender_applications where organization_id = ${ctx.orgId} and tender_id = ${z.string().uuid().parse(tenderId)}`);
    revalidatePath("/opportunities/applications");
    return { ok: true, message: "Removed from pipeline" };
  } catch (e) {
    return fail(e);
  }
}
