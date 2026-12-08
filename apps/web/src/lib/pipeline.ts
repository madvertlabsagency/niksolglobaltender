import "server-only";
import { withSystem, type Tx } from "./db";
import { computeMatches, loadThresholds } from "./matching/run";
import { notify } from "./notify";
import { generateSubcontractingForAwards } from "./subcontracting";

type JobPayload = { run_id?: string; source_key?: string; new_tenders?: string[]; changed_tenders?: string[]; new_awards?: string[] };

async function orgIds(tx: Tx): Promise<string[]> {
  return (await tx`select id from public.organizations order by created_at`).map((r) => r.id as string);
}

/** Post-ingest intelligence for one batch of new/changed records, for every organization. */
async function processBatch(tx: Tx, p: JobPayload) {
  const tenderIds = [...new Set([...(p.new_tenders ?? []), ...(p.changed_tenders ?? [])])];
  const awardIds = p.new_awards ?? [];
  const out = { matches: 0, notifications: 0, subcontracting: 0 };
  for (const orgId of await orgIds(tx)) {
    const thresholds = await loadThresholds(tx, orgId);
    const r = await computeMatches(tx, orgId, { tenderIds, awardIds });
    out.matches += r.written;
    for (const m of r.highMatches) {
      const [row] = m.kind === "tender"
        ? await tx`select title, source_url, published_at, first_seen_at from public.tenders where id = ${m.id}`
        : await tx`select title, source_url, award_date::timestamptz as published_at, first_seen_at from public.contract_awards where id = ${m.id}`;
      if (!row) continue;
      out.notifications += await notify(tx, {
        orgId, eventType: "high_match_opportunity", priority: m.total >= thresholds.high_match ? "high" : "normal",
        title: `${Math.round(m.total)}/100 match: ${row.title}`, body: "Explainable match against NIKSOL's verified profile. Not a probability of winning.",
        entityType: m.kind, entityId: m.id, linkPath: m.kind === "tender" ? `/tenders/${m.id}` : `/awards/${m.id}`,
        sourceUrl: row.source_url, sourcePublishedAt: row.published_at, ingestedAt: row.first_seen_at, dedupKey: `high_match:${m.kind}:${m.id}`,
      });
    }
    // New solar / renewable awards relevant to the organization's monitored markets
    if (awardIds.length) {
      const awards = await tx`
        select a.id, a.title, a.source_url, a.award_date, a.first_seen_at, a.country_code, coalesce((a.classification->>'solar')::boolean, false) as solar,
          (select string_agg(coalesce(c.name, s.supplier_name_raw), ', ') from public.contract_award_suppliers s left join public.contractors c on c.id = s.contractor_id where s.award_id = a.id) as suppliers
        from public.contract_awards a join public.countries c on c.code = a.country_code
        where a.id = any(${awardIds}::uuid[]) and a.duplicate_of is null and a.is_demo = false and a.relevance_score >= 40 and c.collection_enabled
          and (a.award_date is null or a.award_date > current_date - 120)`;
      for (const a of awards) {
        out.notifications += await notify(tx, {
          orgId, eventType: "new_award", priority: a.solar ? "high" : "normal",
          title: `${a.solar ? "Solar contract" : "Energy contract"} awarded${a.suppliers ? ` to ${a.suppliers}` : ""}: ${a.title}`,
          entityType: "award", entityId: a.id, linkPath: `/awards/${a.id}`, sourceUrl: a.source_url, sourcePublishedAt: a.award_date, ingestedAt: a.first_seen_at,
          dedupKey: `new_award:${a.id}`,
        });
      }
      out.subcontracting += await generateSubcontractingForAwards(tx, orgId, awardIds);
    }
    // Amendments, extensions and cancellations on tenders the organization is following
    if (tenderIds.length) {
      const changes = await tx`
        select am.id, am.amendment_type, am.description, am.new_deadline_at, am.source_url, am.detected_at, t.id as tender_id, t.title
        from public.tender_amendments am join public.tenders t on t.id = am.tender_id
        where am.tender_id = any(${tenderIds}::uuid[]) and am.detected_at > now() - interval '2 days'
          and (exists (select 1 from public.opportunity_matches m where m.organization_id = ${orgId} and m.tender_id = t.id and m.user_status in ('saved', 'pursuing'))
            or exists (select 1 from public.watchlist_items w where w.organization_id = ${orgId} and w.entity_type = 'tender' and w.entity_id = t.id)
            or exists (select 1 from public.crm_opportunities o where o.organization_id = ${orgId} and o.tender_id = t.id))`;
      for (const c of changes) {
        const type = c.amendment_type === "cancellation" ? "tender_cancelled" : c.amendment_type === "deadline_change" ? "deadline_extended" : "tender_amended";
        out.notifications += await notify(tx, {
          orgId, eventType: type, priority: type === "tender_cancelled" ? "high" : "normal",
          title: `${type === "tender_cancelled" ? "Cancelled" : type === "deadline_extended" ? "Deadline changed" : "Amended"}: ${c.title}`,
          body: c.description, entityType: "tender", entityId: c.tender_id, linkPath: `/tenders/${c.tender_id}`, sourceUrl: c.source_url,
          ingestedAt: c.detected_at, dedupKey: `amend:${c.id}`,
        });
      }
    }
  }
  return out;
}

/** Time-based checks. Safe to run repeatedly: every notification has a dedup key. */
async function periodicScans(tx: Tx) {
  let n = 0;
  for (const orgId of await orgIds(tx)) {
    const due = await tx`
      select t.id, t.title, t.deadline_at, t.source_url from public.tenders t
      where t.deadline_at between now() and now() + interval '7 days'
        and (exists (select 1 from public.opportunity_matches m where m.organization_id = ${orgId} and m.tender_id = t.id and m.user_status in ('saved', 'pursuing'))
          or exists (select 1 from public.watchlist_items w where w.organization_id = ${orgId} and w.entity_type = 'tender' and w.entity_id = t.id)
          or exists (select 1 from public.crm_opportunities o where o.organization_id = ${orgId} and o.tender_id = t.id and o.stage not in ('contract_won', 'contract_lost')))`;
    for (const t of due) {
      const days = Math.ceil((new Date(t.deadline_at).getTime() - Date.now()) / 86400000);
      const bucket = days <= 1 ? "1d" : days <= 3 ? "3d" : "7d";
      n += await notify(tx, {
        orgId, eventType: "deadline_approaching", priority: days <= 3 ? "urgent" : "high", title: `Deadline in ${days} day${days === 1 ? "" : "s"}: ${t.title}`,
        entityType: "tender", entityId: t.id, linkPath: `/tenders/${t.id}`, sourceUrl: t.source_url, dedupKey: `deadline:${t.id}:${bucket}`,
      });
    }
    const follow = await tx`
      select id, title, due_at, assignee_id from public.tasks where organization_id = ${orgId} and status in ('todo', 'in_progress')
        and assignee_id is not null and due_at < now() + interval '1 day'`;
    for (const t of follow) {
      n += await notify(tx, {
        orgId, eventType: "crm_follow_up_due", priority: "high", title: `Due: ${t.title}`, entityType: "task", entityId: t.id, linkPath: "/bd/tasks",
        dedupKey: `task_due:${t.id}:${new Date(t.due_at).toISOString().slice(0, 10)}`, userIds: [t.assignee_id],
      });
    }
    const unattended = await tx`
      select m.id, m.tender_id, t.title from public.opportunity_matches m join public.tenders t on t.id = m.tender_id
      where m.organization_id = ${orgId} and m.user_status = 'new' and not m.disqualified and m.total_score >= 70
        and m.created_at < now() - interval '3 days' and t.deadline_at > now()`;
    for (const u of unattended) {
      n += await notify(tx, { orgId, eventType: "unattended_priority", priority: "high", title: `Not yet reviewed: ${u.title}`, entityType: "tender", entityId: u.tender_id, linkPath: `/tenders/${u.tender_id}`, dedupKey: `unattended:${u.id}` });
    }
    const failing = await tx`select id, name, status::text, status_reason from public.procurement_sources where enabled and status in ('failed', 'degraded', 'delayed')`;
    const admins = (await tx`select user_id from public.organization_members where organization_id = ${orgId} and status = 'active' and role in ('org_admin', 'bd_manager')`).map((r) => r.user_id);
    for (const s of failing) {
      n += await notify(tx, {
        orgId, eventType: "source_failure", priority: s.status === "failed" ? "high" : "normal", title: `Data source ${s.status}: ${s.name}`, body: s.status_reason,
        entityType: "source", entityId: s.id, linkPath: "/admin/sources", dedupKey: `source:${s.id}:${s.status}:${new Date().toISOString().slice(0, 10)}`, userIds: admins,
      });
    }
  }
  return n;
}

export async function runPipeline(opts: { maxJobs?: number; scans?: boolean } = {}) {
  const summary = { jobs: 0, matches: 0, notifications: 0, subcontracting: 0, failed: 0 };
  for (let i = 0; i < (opts.maxJobs ?? 20); i++) {
    const job = await withSystem(async (tx) => {
      const [j] = await tx`
        update public.job_queue set status = 'running', locked_by = 'web', locked_at = now(), attempts = attempts + 1
        where id = (select id from public.job_queue where job_type in ('post_ingest', 'match_recompute') and status = 'queued' and run_after <= now()
                    order by priority, created_at for update skip locked limit 1)
        returning id, job_type, payload, organization_id, attempts, max_attempts`;
      return j;
    });
    if (!job) break;
    try {
      const r = await withSystem(async (tx) => {
        if (job.job_type === "match_recompute") {
          const ids = job.organization_id ? [job.organization_id as string] : await orgIds(tx);
          let written = 0;
          for (const o of ids) written += (await computeMatches(tx, o, { all: true })).written;
          return { matches: written, notifications: 0, subcontracting: 0 };
        }
        return processBatch(tx, job.payload as JobPayload);
      });
      summary.matches += r.matches;
      summary.notifications += r.notifications;
      summary.subcontracting += r.subcontracting;
      await withSystem((tx) => tx`update public.job_queue set status = 'succeeded', finished_at = now(), result = ${tx.json(r)}, last_error = null where id = ${job.id}`);
      summary.jobs++;
    } catch (e) {
      summary.failed++;
      const msg = e instanceof Error ? e.message : String(e);
      await withSystem((tx) => tx`
        update public.job_queue set status = case when attempts >= max_attempts then 'dead' else 'queued' end,
          run_after = now() + (attempts * interval '5 minutes'), last_error = ${msg.slice(0, 2000)}, locked_by = null where id = ${job.id}`);
    }
  }
  if (opts.scans !== false) summary.notifications += await withSystem(periodicScans);
  return summary;
}

export async function enqueueRecompute(orgId: string | null, requestedBy: string | null) {
  await withSystem((tx) => tx`
    insert into public.job_queue (job_type, organization_id, payload, priority, idempotency_key, created_by)
    values ('match_recompute', ${orgId}, '{}'::jsonb, 5, ${`match_recompute:${orgId ?? "all"}:${new Date().toISOString().slice(0, 16)}`}, ${requestedBy})
    on conflict (idempotency_key) do nothing`);
}
