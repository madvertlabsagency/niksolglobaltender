"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser, withSystem } from "../db";
import { computeMatches } from "../matching/run";
import { audit } from "../audit";
import { actionContext, fail, type ActionResult } from "./context";

const uuid = z.string().uuid();

async function ensureMatch(orgId: string, kind: "tender" | "award", id: string) {
  // matches are computed by the system for relevant records; create on demand for others
  await withSystem(async (tx) => {
    const col = kind === "tender" ? "tender_id" : "award_id";
    const [m] = await tx.unsafe(`select id from public.opportunity_matches where organization_id = $1 and ${col} = $2`, [orgId, id]);
    if (!m) await computeMatches(tx, orgId, kind === "tender" ? { tenderIds: [id] } : { awardIds: [id] });
  });
}

export async function setOpportunityStatus(kind: "tender" | "award", id: string, status: "saved" | "pursuing" | "dismissed" | "reviewed" | "new"): Promise<ActionResult> {
  try {
    const ctx = await actionContext("write");
    uuid.parse(id);
    z.enum(["saved", "pursuing", "dismissed", "reviewed", "new"]).parse(status);
    await ensureMatch(ctx.orgId, kind, id);
    const col = kind === "tender" ? "tender_id" : "award_id";
    const r = await withUser(ctx.userId, (tx) => tx.unsafe(
      `update public.opportunity_matches set user_status = $1, updated_at = now() where organization_id = $2 and ${col} = $3 returning id`, [status, ctx.orgId, id]));
    if (!r.length) return { ok: false, error: "This record is below the relevance threshold and has no match to save. Add it to a watchlist instead." };
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: `opportunity.${status}`, entityType: kind, entityId: id });
    revalidatePath(kind === "tender" ? `/tenders/${id}` : `/awards/${id}`);
    return { ok: true, message: status === "saved" ? "Saved to opportunities" : `Marked ${status}` };
  } catch (e) {
    return fail(e);
  }
}

export async function bulkSaveTenders(ids: string[]): Promise<ActionResult> {
  try {
    const ctx = await actionContext("write");
    const list = z.array(uuid).max(200).parse(ids);
    for (const id of list) await ensureMatch(ctx.orgId, "tender", id);
    const r = await withUser(ctx.userId, (tx) => tx`
      update public.opportunity_matches set user_status = 'saved', updated_at = now()
      where organization_id = ${ctx.orgId} and tender_id = any(${list}::uuid[]) and user_status in ('new', 'reviewed') returning id`);
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: "opportunity.bulk_saved", entityType: "tender", details: { count: r.length } });
    return { ok: true, message: `${r.length} saved` };
  } catch (e) {
    return fail(e);
  }
}

export async function addToWatchlist(entityType: "tender" | "award" | "contractor" | "procuring_entity" | "country" | "keyword", entityIds: string[], watchlistId?: string | null, value?: string | null): Promise<ActionResult> {
  try {
    const ctx = await actionContext("write");
    const list = z.array(uuid).max(200).parse(entityIds);
    const id = await withUser(ctx.userId, async (tx) => {
      let wl = watchlistId ? uuid.parse(watchlistId) : null;
      if (!wl) {
        const [existing] = await tx`select id from public.watchlists where organization_id = ${ctx.orgId} and owner_id = ${ctx.userId} order by created_at limit 1`;
        wl = existing?.id ?? (await tx`insert into public.watchlists (organization_id, name, owner_id, is_shared) values (${ctx.orgId}, 'My watchlist', ${ctx.userId}, false) returning id`)[0].id;
      }
      if (list.length) {
        await tx`insert into public.watchlist_items (organization_id, watchlist_id, entity_type, entity_id, added_by)
                 select ${ctx.orgId}, ${wl}, ${entityType}, e, ${ctx.userId} from unnest(${list}::uuid[]) e
                 where not exists (select 1 from public.watchlist_items w where w.watchlist_id = ${wl} and w.entity_id = e)`;
      } else if (value) {
        await tx`insert into public.watchlist_items (organization_id, watchlist_id, entity_type, value, added_by) values (${ctx.orgId}, ${wl}, ${entityType}, ${value.slice(0, 200)}, ${ctx.userId})`;
      }
      return wl as string;
    });
    return { ok: true, message: "Added to watchlist", id };
  } catch (e) {
    return fail(e);
  }
}

export async function assignOpportunity(kind: "tender" | "award", id: string, userId: string | null): Promise<ActionResult> {
  try {
    const ctx = await actionContext("write");
    uuid.parse(id);
    if (userId) uuid.parse(userId);
    await ensureMatch(ctx.orgId, kind, id);
    const col = kind === "tender" ? "tender_id" : "award_id";
    await withUser(ctx.userId, async (tx) => {
      if (userId) {
        const [mem] = await tx`select 1 from public.organization_members where organization_id = ${ctx.orgId} and user_id = ${userId} and status = 'active'`;
        if (!mem) throw new Error("Assignee is not a member of this organization");
      }
      await tx.unsafe(`update public.opportunity_matches set assigned_to = $1, user_status = case when user_status = 'new' then 'reviewed' else user_status end, updated_at = now()
                       where organization_id = $2 and ${col} = $3`, [userId, ctx.orgId, id]);
    });
    if (userId && userId !== ctx.userId) {
      const [t] = await withSystem((tx) => tx.unsafe(`select title from public.${kind === "tender" ? "tenders" : "contract_awards"} where id = $1`, [id]));
      await withSystem((tx) => tx`insert into public.notifications (organization_id, user_id, event_type, priority, title, entity_type, entity_id, link_path, dedup_key)
        values (${ctx.orgId}, ${userId}, 'task_assigned', 'normal', ${"Assigned to you: " + (t?.title ?? "opportunity")}, ${kind}, ${id}, ${kind === "tender" ? `/tenders/${id}` : `/awards/${id}`}, ${`assign:${kind}:${id}:${userId}`})
        on conflict (user_id, dedup_key) do nothing`);
    }
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: "opportunity.assigned", entityType: kind, entityId: id, details: { assignee: userId } });
    revalidatePath(kind === "tender" ? `/tenders/${id}` : `/awards/${id}`);
    return { ok: true, message: userId ? "Assigned" : "Unassigned" };
  } catch (e) {
    return fail(e);
  }
}

export async function setDeadlineReminder(tenderId: string, daysBefore: number): Promise<ActionResult> {
  try {
    const ctx = await actionContext("write");
    uuid.parse(tenderId);
    const d = z.number().int().min(0).max(60).parse(daysBefore);
    const r = await withUser(ctx.userId, async (tx) => {
      const [t] = await tx`select title, deadline_at from public.tenders where id = ${tenderId}`;
      if (!t?.deadline_at) return null;
      const remind = new Date(new Date(t.deadline_at).getTime() - d * 86400000);
      if (remind.getTime() < Date.now()) return "past";
      const [task] = await tx`insert into public.tasks (organization_id, title, status, priority, due_at, reminder_at, assignee_id, related_type, related_id, created_by)
        values (${ctx.orgId}, ${"Submission deadline: " + String(t.title).slice(0, 200)}, 'todo', 'high', ${t.deadline_at}, ${remind}, ${ctx.userId}, 'tender', ${tenderId}, ${ctx.userId}) returning id`;
      return task.id as string;
    });
    if (r === null) return { ok: false, error: "This tender has no published deadline." };
    if (r === "past") return { ok: false, error: "That reminder time has already passed." };
    return { ok: true, message: `Reminder set ${d} day(s) before the deadline`, id: r };
  } catch (e) {
    return fail(e);
  }
}

export async function createDealFromRecord(kind: "tender" | "award", id: string): Promise<ActionResult> {
  try {
    const ctx = await actionContext("write");
    uuid.parse(id);
    const dealId = await withUser(ctx.userId, async (tx) => {
      const [existing] = await tx.unsafe(`select id from public.crm_opportunities where organization_id = $1 and ${kind === "tender" ? "tender_id" : "award_id"} = $2 limit 1`, [ctx.orgId, id]);
      if (existing) return existing.id as string;
      const [m] = await tx.unsafe(`select id, best_route from public.opportunity_matches where organization_id = $1 and ${kind === "tender" ? "tender_id" : "award_id"} = $2`, [ctx.orgId, id]);
      if (kind === "tender") {
        const [t] = await tx`select t.title, t.estimated_value, t.currency, t.source_url, s.name as source from public.tenders t join public.procurement_sources s on s.id = t.source_id where t.id = ${id}`;
        if (!t) throw new Error("not found");
        const type = { direct_bid: "direct_bid", subcontract: "subcontracting", jv: "joint_venture", supply: "equipment_supply" }[m?.best_route as string] ?? "direct_bid";
        const [d] = await tx`insert into public.crm_opportunities (organization_id, title, stage, opportunity_type, owner_id, tender_id, match_id, source_summary, estimated_value, currency, priority, created_by)
          values (${ctx.orgId}, ${String(t.title).slice(0, 300)}, 'opportunity_discovered', ${type}, ${ctx.userId}, ${id}, ${m?.id ?? null},
                  ${`Tender from ${t.source}. ${t.source_url ?? ""}`.trim()}, ${t.estimated_value}, ${t.currency?.trim() || null}, 'medium', ${ctx.userId}) returning id`;
        return d.id as string;
      }
      const [a] = await tx`select a.title, a.amount, a.currency, a.source_url, s.name as source,
          (select s2.contractor_id from public.contract_award_suppliers s2 where s2.award_id = a.id and s2.contractor_id is not null limit 1) as contractor_id
        from public.contract_awards a join public.procurement_sources s on s.id = a.source_id where a.id = ${id}`;
      if (!a) throw new Error("not found");
      let companyId: string | null = null;
      if (a.contractor_id) {
        const [c] = await tx`select name, country_code, website from public.contractors where id = ${a.contractor_id}`;
        const [co] = await tx`insert into public.crm_companies (organization_id, contractor_id, name, country_code, website, company_type, relationship, created_by)
          values (${ctx.orgId}, ${a.contractor_id}, ${c.name}, ${c.country_code}, ${c.website}, 'epc_contractor', 'prospect', ${ctx.userId})
          on conflict (organization_id, contractor_id) where contractor_id is not null do update set updated_at = now() returning id`;
        companyId = co.id;
      }
      const [d] = await tx`insert into public.crm_opportunities (organization_id, title, stage, opportunity_type, company_id, owner_id, award_id, match_id, source_summary, currency, priority, created_by)
        values (${ctx.orgId}, ${"Subcontracting: " + String(a.title).slice(0, 280)}, 'opportunity_discovered', 'subcontracting', ${companyId}, ${ctx.userId}, ${id}, ${m?.id ?? null},
                ${`Contract award from ${a.source}. ${a.source_url ?? ""}`.trim()}, ${a.currency?.trim() || null}, 'medium', ${ctx.userId}) returning id`;
      return d.id as string;
    });
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: "crm.deal_created", entityType: "crm_opportunity", entityId: dealId, details: { from: kind, id } });
    return { ok: true, message: "CRM deal ready", id: dealId };
  } catch (e) {
    return fail(e);
  }
}
