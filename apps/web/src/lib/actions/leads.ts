"use server";

import { createHash, randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withSystem, withUser } from "../db";
import { audit } from "../audit";
import { rateLimit } from "../rate-limit";
import { computeMatches } from "../matching/run";
import { actionContext, fail, type ActionResult } from "./context";

/* ---------------- Private tenders ---------------- */

const PrivateTender = z.object({
  title: z.string().trim().min(8, "Enter the tender title as advertised").max(500),
  buyer: z.string().trim().min(2, "Enter the buyer (e.g. Ziauddin University)").max(200),
  city: z.string().trim().max(100).optional().default(""),
  deadline: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/, "Enter the closing date"),
  value: z.string().trim().optional().default(""),
  sourceUrl: z.string().trim().max(1000).optional().default(""),
  sourceNote: z.string().trim().min(2, "Say where the tender was seen (newspaper and date, website, invitation letter)").max(300),
  details: z.string().trim().max(5000).optional().default(""),
});

export async function addPrivateTender(input: Record<string, string>): Promise<ActionResult> {
  try {
    const ctx = await actionContext("write");
    const p = PrivateTender.safeParse(input);
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid input" };
    const d = p.data;
    if (d.sourceUrl && !/^https?:\/\//i.test(d.sourceUrl)) return { ok: false, error: "The source link must start with http:// or https://" };
    const value = d.value ? Number(d.value.replace(/[,\s]/g, "")) : null;
    if (value !== null && (!Number.isFinite(value) || value < 0)) return { ok: false, error: "Enter the estimated value as a number in PKR" };
    // Closing time is Pakistan time; a date alone means end of that day.
    const deadline = d.deadline.includes("T") ? `${d.deadline}:00+05:00` : `${d.deadline}T23:59:00+05:00`;
    const description = [d.details, `Seen in: ${d.sourceNote}`].filter(Boolean).join("\n\n");
    const id = await withSystem(async (tx) => {
      const [src] = await tx`select id from public.procurement_sources where key = 'manual_private_tenders'`;
      if (!src) throw new Error("The private tender source is not set up");
      const [ent] = await tx`
        insert into public.procuring_entities (name, country_code, entity_type) values (${d.buyer}, 'PK', 'private')
        on conflict (normalized_name, coalesce(country_code, '--')) do update set updated_at = now() returning id`;
      const [t] = await tx`
        insert into public.tenders (source_id, source_record_id, title, description, country_code, location, procuring_entity_id,
          notice_kind, lifecycle_status, bidding_scope, estimated_value, currency, value_is_disclosed, published_at, deadline_at,
          deadline_raw, deadline_timezone, deadline_is_date_only, source_url, relevance_score, industries, classification,
          content_hash, entered_by)
        values (${src.id}, ${randomUUID()}, ${d.title}, ${description}, 'PK', ${d.city || null}, ${ent.id},
          'invitation_for_bids', 'published', 'national', ${value}, ${value === null ? null : "PKR"}, ${value !== null}, now(), ${deadline},
          ${d.deadline}, 'Asia/Karachi', ${!d.deadline.includes("T")}, ${d.sourceUrl || null},
          case when public.is_solar_title(${d.title}) then 90 else 0 end,
          case when public.is_solar_title(${d.title}) then array['solar_epc'] else array[]::text[] end,
          ${{ engine: "manual", private: true, source_note: d.sourceNote } as never}::jsonb,
          ${createHash("sha256").update(d.title + d.buyer + d.deadline).digest("hex")}, ${ctx.userId})
        returning id`;
      await computeMatches(tx, ctx.orgId, { tenderIds: [t.id as string] });
      return t.id as string;
    });
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: "tender.private_added", entityType: "tender", entityId: id });
    revalidatePath("/tenders/private");
    return { ok: true, message: "Private tender added and scored for NIKSOL", id };
  } catch (e) {
    return fail(e);
  }
}

/* ---------------- Residential leads ---------------- */

const PHONE = /^\+?[\d\s()-]{10,20}$/;
const Lead = z.object({
  fullName: z.string().trim().min(2, "Enter your name").max(120),
  phone: z.string().trim().regex(PHONE, "Enter a phone number such as 0300 1234567"),
  email: z.string().trim().max(200).optional().default(""),
  city: z.string().trim().max(100).optional().default(""),
  area: z.string().trim().max(150).optional().default(""),
  propertyType: z.enum(["home", "shop", "office", "factory", "farm", "school", "other"]).default("home"),
  monthlyBill: z.string().trim().optional().default(""),
  systemSize: z.string().trim().optional().default(""),
  interest: z.enum(["on_grid", "hybrid", "off_grid", "net_metering", "battery_only", "solar_pump", "not_sure"]).default("not_sure"),
  message: z.string().trim().max(2000).optional().default(""),
});

function num(s: string) {
  const n = Number(s.replace(/[,\s]/g, ""));
  return s && Number.isFinite(n) && n >= 0 ? n : null;
}

/** Public quote request from /get-solar. No login; rate limited; needs explicit consent. */
export async function submitQuoteRequest(input: Record<string, string>): Promise<ActionResult> {
  try {
    if (input.website) return { ok: true, message: "Thank you" }; // honeypot
    const ip = ((await headers()).get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
    if (!rateLimit(`quote:${ip}`, 5, 60 * 60 * 1000)) return { ok: false, error: "Too many requests. Please call or WhatsApp us instead." };
    if (input.consent !== "on") return { ok: false, error: "Please allow NIKSOL to contact you about your request" };
    const p = Lead.safeParse(input);
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid input" };
    const d = p.data;
    if (d.email && !z.string().email().safeParse(d.email).success) return { ok: false, error: "Enter a valid email or leave it empty" };
    await withSystem(async (tx) => {
      const [org] = await tx`select id from public.organizations order by created_at limit 1`;
      if (!org) throw new Error("not configured");
      await tx`insert into public.residential_leads (organization_id, full_name, phone, email, city, area, property_type,
                 monthly_bill_pkr, system_size_kw, interest, channel, message, consent)
               values (${org.id}, ${d.fullName}, ${d.phone}, ${d.email || null}, ${d.city || null}, ${d.area || null}, ${d.propertyType},
                 ${num(d.monthlyBill)}, ${num(d.systemSize)}, ${d.interest}, 'website', ${d.message || null}, true)`;
    });
    return { ok: true, message: "Thank you! The NIKSOL team will contact you shortly." };
  } catch (e) {
    return fail(e);
  }
}

const ManualLead = Lead.extend({
  channel: z.enum(["website", "whatsapp", "facebook", "instagram", "phone", "referral", "walk_in", "other"]).default("whatsapp"),
  notes: z.string().trim().max(2000).optional().default(""),
});

/** A teammate records a lead who contacted NIKSOL (WhatsApp, Facebook message, call, referral...). */
export async function addLead(input: Record<string, string>): Promise<ActionResult> {
  try {
    const ctx = await actionContext("write");
    const p = ManualLead.safeParse(input);
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid input" };
    const d = p.data;
    await withUser(ctx.userId, (tx) => tx`
      insert into public.residential_leads (organization_id, full_name, phone, email, city, area, property_type, monthly_bill_pkr,
        system_size_kw, interest, channel, message, notes, consent, created_by)
      values (${ctx.orgId}, ${d.fullName}, ${d.phone}, ${d.email || null}, ${d.city || null}, ${d.area || null}, ${d.propertyType},
        ${num(d.monthlyBill)}, ${num(d.systemSize)}, ${d.interest}, ${d.channel}, ${d.message || null}, ${d.notes || null}, true, ${ctx.userId})`);
    revalidatePath("/bd/residential");
    return { ok: true, message: "Lead added" };
  } catch (e) {
    return fail(e);
  }
}

const STATUSES = ["new", "contacted", "site_survey", "quoted", "won", "lost"] as const;

export async function setLeadStatus(id: string, status: string): Promise<ActionResult> {
  try {
    const ctx = await actionContext("write");
    if (!z.string().uuid().safeParse(id).success || !(STATUSES as readonly string[]).includes(status)) return { ok: false, error: "Invalid input" };
    await withUser(ctx.userId, (tx) => tx`
      update public.residential_leads set status = ${status}, updated_at = now() where id = ${id} and organization_id = ${ctx.orgId}`);
    revalidatePath("/bd/residential");
    return { ok: true, message: "Status updated" };
  } catch (e) {
    return fail(e);
  }
}
