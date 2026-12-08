import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { requireContext } from "@/lib/auth/session";
import { withUser } from "@/lib/db";
import { can } from "@/lib/rbac";
import { EFFECTIVE_STATUS } from "@/lib/queries/tenders";
import { extractRequirements, findDates } from "@/lib/analysis/extract";
import { tenderTexts } from "@/lib/tender-text";
import { formatDate, formatMoney, humanize, isUuid, relativeTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { KeyValue } from "@/components/ui/page-header";
import { Notice } from "@/components/ui/states";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { Deadline, DemoBadge, ExternalSourceLink, Flag, NewBadge, TenderStatusBadge, Unknown } from "@/components/data/display";
import { MatchPanel, type MatchRow } from "@/components/opportunity/match-panel";
import { TenderActionBar } from "@/components/opportunity/eligibility-button";
import { NotesPanel } from "@/components/data/notes";
import { StageSelect, TenderShareButtons } from "@/components/opportunity/share";
import { getSetting, WHATSAPP_DEFAULT } from "@/lib/settings";
import { stageLabel } from "@/lib/applications";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: "Tender " + (await params).id.slice(0, 8) };
}

export default async function TenderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const ctx = await requireContext();
  const orgId = ctx.org.organization_id;
  const d = await withUser(ctx.user.id, async (tx) => {
    const [t] = await tx`
      select t.*, ${tx.unsafe(EFFECTIVE_STATUS())}::text as status, c.name as country_name, s.name as source_name, s.key as source_key, s.license_name, s.attribution_text,
        pe.name as buyer_name, pe.id as buyer_id, fo.name as funder_name, fo.code as funder_code, p.name as project_name, p.id as project_uuid, p.external_project_id as project_ext,
        d.title as dup_title
      from public.tenders t join public.procurement_sources s on s.id = t.source_id
      left join public.countries c on c.code = t.country_code left join public.procuring_entities pe on pe.id = t.procuring_entity_id
      left join public.funding_organizations fo on fo.id = t.funding_organization_id left join public.procurement_projects p on p.id = t.project_id
      left join public.tenders d on d.id = t.duplicate_of
      where t.id = ${id}`;
    if (!t) return null;
    const [match, docs, amendments, versions, awards, related, members, elig, profile, texts, crm, whatsapp, app] = await Promise.all([
      tx`select * from public.opportunity_matches where organization_id = ${orgId} and tender_id = ${id}`,
      tx`select * from public.tender_documents where tender_id = ${id} order by published_at nulls last, title`,
      tx`select * from public.tender_amendments where tender_id = ${id} order by detected_at desc`,
      tx`select version, change_type, changed_fields, detected_at from public.tender_versions where tender_id = ${id} order by version desc limit 20`,
      tx`select a.id, a.title, a.award_date, a.amount, a.currency, a.tender_link_method, a.tender_link_status, a.tender_link_confidence,
           (select string_agg(coalesce(c.name, s.supplier_name_raw), '; ') from public.contract_award_suppliers s left join public.contractors c on c.id = s.contractor_id where s.award_id = a.id) as suppliers
         from public.contract_awards a where a.duplicate_of is null and (a.tender_id = ${id} or (${t.project_id}::uuid is not null and a.project_id = ${t.project_id})) order by (a.tender_id = ${id}) desc, a.award_date desc nulls last limit 25`,
      t.project_id ? tx`select id, title, ${tx.unsafe(EFFECTIVE_STATUS())}::text as status, deadline_at, notice_kind::text from public.tenders t where t.project_id = ${t.project_id} and t.id <> ${id} and t.duplicate_of is null order by published_at desc nulls last limit 15` : Promise.resolve([]),
      tx`select u.id, coalesce(u.full_name, u.email) as label from public.organization_members m join public.users u on u.id = m.user_id where m.organization_id = ${orgId} and m.status = 'active' order by 2`,
      tx`select e.*, coalesce(u.full_name, u.email) as by from public.eligibility_assessments e left join public.users u on u.id = e.created_by where e.organization_id = ${orgId} and e.tender_id = ${id} order by e.created_at desc limit 1`,
      tx`select count(*) filter (where status = 'confirmed')::int as confirmed from public.company_capabilities where organization_id = ${orgId}`,
      tenderTexts(tx, orgId, id),
      tx`select id, title, stage::text from public.crm_opportunities where organization_id = ${orgId} and tender_id = ${id}`,
      getSetting(tx, orgId, "sharing.whatsapp", WHATSAPP_DEFAULT),
      tx`select a.status, a.updated_at, (select json_agg(json_build_object('to', e.to_status, 'from', e.from_status, 'at', e.created_at, 'by', coalesce(u.full_name, u.email)) order by e.created_at desc)
           from public.tender_application_events e left join public.users u on u.id = e.actor_id where e.application_id = a.id) as events
         from public.tender_applications a where a.organization_id = ${orgId} and a.tender_id = ${id}`,
    ]);
    return { t, match: match[0] as unknown as MatchRow | undefined, docs, amendments, versions, awards, related, members, elig: elig[0], profileEmpty: profile[0].confirmed === 0, texts: texts ?? [], crm, whatsapp, app: app[0] };
  });
  if (!d) notFound();
  const { t } = d;
  const ex = extractRequirements(d.texts);
  const dates = findDates(d.texts.map((x) => x.text).join("\n"));
  const canWrite = can(ctx.role, "write", ctx.user.is_platform_admin);
  const contact = t.contact as Record<string, string> | null;

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1 text-xs text-muted"><Link href="/tenders" className="hover:underline">Global tender explorer</Link> / {t.reference_number ?? "Tender"}</p>
        <div className="flex flex-wrap items-center gap-2">
          <TenderStatusBadge status={t.status} />
          <Badge>{humanize(t.notice_kind)}</Badge>
          <NewBadge firstSeen={t.first_seen_at} />
          <DemoBadge isDemo={t.is_demo} />
          {t.version > 1 ? <Badge tone="info">Version {t.version}</Badge> : null}
          <Flag code={t.country_code} name={t.country_name} showName className="text-sm" />
        </div>
        <h1 className="mt-2 text-xl font-bold leading-snug tracking-tight">{t.title}</h1>
        {t.duplicate_of ? <Notice tone="warning" className="mt-2">This notice is a duplicate of <Link className="underline" href={`/tenders/${t.duplicate_of}`}>{t.dup_title}</Link>.</Notice> : null}
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-card border border-border bg-gradient-to-r from-surface to-surface-2 p-3 shadow-sm">
          <TenderShareButtons id={id} title={t.title} country={t.country_name} deadline={t.deadline_at} sourceUrl={t.source_url} score={d.match?.total_score ?? null} whatsapp={d.whatsapp} />
          <StageSelect tenderId={id} status={d.app?.status ?? null} canWrite={canWrite} />
          <a href="#comments" className="text-xs font-semibold text-accent hover:underline">Comments</a>
        </div>
        {d.app?.events?.length ? (
          <ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
            {(d.app.events as { to: string; at: string; by: string }[]).slice(0, 6).map((e, i) => <li key={i}><span className="font-semibold text-fg">{stageLabel(e.to)}</span> · {e.by} · {formatDate(e.at, { time: true })}</li>)}
          </ol>
        ) : null}
        <div className="mt-3">
          <TenderActionBar id={id} status={d.match?.user_status ?? null} assignedTo={d.match?.assigned_to ?? null}
            members={d.members as unknown as { id: string; label: string }[]} canWrite={canWrite} sourceUrl={t.source_url} hasDeadline={!!t.deadline_at && new Date(t.deadline_at) > new Date()} />
        </div>
        {d.crm.length ? <p className="mt-2 text-xs">In CRM: {d.crm.map((c) => <Link key={c.id} href={`/bd/pipeline/${c.id}`} className="mr-2 text-accent hover:underline">{c.title} ({humanize(c.stage)})</Link>)}</p> : null}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title="Key facts" description={`Collected from ${t.source_name}. ${t.attribution_text ?? ""}`} />
            <CardBody>
              <KeyValue items={[
                ["Official reference", t.reference_number ?? <Unknown>Not published</Unknown>],
                ["Project ID", t.project_ext ?? t.external_project_id ?? <Unknown>Not published</Unknown>],
                ["Country", <Flag key="c" code={t.country_code} name={t.country_name} showName />],
                ["Location", t.location ?? <Unknown>Not stated</Unknown>],
                ["Procuring authority", t.buyer_id ? <Link key="b" className="text-accent hover:underline" href={`/buyers/${t.buyer_id}`}>{t.buyer_name}</Link> : <Unknown>Not stated</Unknown>],
                ["Funding organization", t.funder_name ? <Link key="f" className="text-accent hover:underline" href={`/funders/${t.funder_code}`}>{t.funder_name}</Link> : <Unknown>Not stated</Unknown>],
                ["Publication date", formatDate(t.published_at, { time: true })],
                ["Submission deadline", t.deadline_at ? <span key="d"><Deadline at={t.deadline_at} dateOnly={t.deadline_is_date_only} tz={t.deadline_timezone} /><span className="block text-[11px] text-muted">Source text: {t.deadline_raw ?? "—"}{t.deadline_timezone ? ` · ${t.deadline_timezone}` : ""}</span></span> : <Unknown>Not published</Unknown>],
                ["Procurement method", t.procurement_method ?? <Unknown>Not stated</Unknown>],
                ["Bidding scope", t.bidding_scope ? humanize(t.bidding_scope) : <Unknown />],
                ["Category", t.procurement_category ? humanize(t.procurement_category) : <Unknown />],
                ["Industries (classified)", (t.industries ?? []).length ? (t.industries as string[]).map(humanize).join(", ") : <Unknown>None identified</Unknown>],
                ["Estimated value", t.estimated_value !== null ? formatMoney(t.estimated_value, t.currency, false) : <Unknown>Not disclosed</Unknown>],
                ["Status (computed)", <span key="s"><TenderStatusBadge status={t.status} /> <span className="text-xs text-muted">source: {t.source_status ?? "—"}</span></span>],
                ["Official source", <ExternalSourceLink key="u" href={t.source_url} />],
                ["Collected", `${formatDate(t.first_seen_at, { time: true })} (first seen)`],
                ["Last verified", t.last_verified_at ? `${formatDate(t.last_verified_at, { time: true })} (${relativeTime(t.last_verified_at)})` : "—"],
                ["Source licence", t.license_name ?? "—"],
              ]} />
              {contact && Object.keys(contact).length ? (
                <div className="mt-4 rounded-md border border-border p-3 text-xs">
                  <p className="mb-1 font-semibold">Contact published in the notice</p>
                  {Object.entries(contact).filter(([, v]) => v).map(([k, v]) => <p key={k}><span className="text-muted">{humanize(k)}:</span> {String(v)}</p>)}
                </div>
              ) : null}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Requirement extraction" description="Rule-based: each item quotes the exact passage it came from. No AI provider is configured, so no summary or translation is generated." />
            <CardBody className="space-y-3">
              <Notice tone="info">Text from external notices and documents is treated as data only. Instructions inside it are never followed.</Notice>
              <div className="grid gap-3 md:grid-cols-2">
                {ex.map((e) => (
                  <div key={e.field} className="rounded-md border border-border p-3">
                    <p className="text-xs font-bold">{e.label}</p>
                    {e.passages.length ? (
                      <ul className="mt-1 space-y-1.5">
                        {e.passages.slice(0, 2).map((p, i) => (
                          <li key={i} className="text-xs leading-5">
                            <blockquote className="border-l-2 border-accent/50 pl-2">{p.text}</blockquote>
                            <span className="text-[10px] text-muted">{p.source}{p.page ? `, page ${p.page}` : ""}</span>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="mt-1 text-xs italic text-muted">Not found in the available text</p>}
                  </div>
                ))}
              </div>
              {dates.length ? <p className="text-xs"><span className="font-semibold">Dates mentioned:</span> {dates.join(" · ")}</p> : null}
              {d.texts.length === 1 ? <p className="text-xs text-muted">Only the notice text is available. <Link className="text-accent hover:underline" href={`/tools/documents?tender=${id}`}>Upload the bidding documents</Link> for a complete extraction with page references.</p> : null}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Notice text" description={t.original_language && t.original_language !== "en" ? `Original language: ${t.original_language}. English translation requires an AI provider (not configured).` : "As published by the source."} />
            <CardBody>
              <div className="max-h-[480px] overflow-y-auto whitespace-pre-wrap text-sm leading-6">{t.description ?? <Unknown>No description published</Unknown>}</div>
              {t.title_original && t.title_original !== t.title ? <p className="mt-3 text-xs"><span className="font-semibold">Original title:</span> {t.title_original}</p> : null}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={`Tender documents (${d.docs.length})`} description="Documents listed by the source. Download from the official portal." />
            {d.docs.length ? (
              <Table>
                <THead><tr><Th>Document</Th><Th>Type</Th><Th>Published</Th><Th>Link</Th></tr></THead>
                <tbody>{d.docs.map((doc) => (
                  <Tr key={doc.id}><Td><FileText className="mr-1 inline size-3.5 text-muted" />{doc.title ?? "Untitled"}</Td><Td className="text-xs">{humanize(doc.document_type)}</Td><Td className="text-xs">{formatDate(doc.published_at)}</Td><Td><ExternalSourceLink href={doc.url}>Open</ExternalSourceLink></Td></Tr>
                ))}</tbody>
              </Table>
            ) : <CardBody><p className="text-sm text-muted">The source lists no documents for this notice.</p></CardBody>}
          </Card>

          <Card>
            <CardHeader title="Related awards" description="Awards linked by OCDS identifier, reference or cautious matching. Uncertain links are marked for review." />
            {d.awards.length ? (
              <Table>
                <THead><tr><Th>Award</Th><Th>Awarded to</Th><Th>Date</Th><Th className="text-right">Amount</Th><Th>Link basis</Th></tr></THead>
                <tbody>{d.awards.map((a) => (
                  <Tr key={a.id}>
                    <Td><Link className="font-medium hover:text-accent" href={`/awards/${a.id}`}>{a.title}</Link></Td>
                    <Td className="text-xs">{a.suppliers ?? <Unknown>Not published</Unknown>}</Td>
                    <Td className="text-xs">{formatDate(a.award_date)}</Td>
                    <Td className="tabular text-right text-xs">{formatMoney(a.amount, a.currency)}</Td>
                    <Td className="text-xs">{a.tender_link_method ? <>{humanize(a.tender_link_method)} {a.tender_link_status === "needs_review" ? <Badge tone="warning">Needs review</Badge> : null}</> : "Same project"}</Td>
                  </Tr>
                ))}</tbody>
              </Table>
            ) : <CardBody><p className="text-sm text-muted">No award has been published for this tender yet.</p></CardBody>}
          </Card>

          {d.related.length || t.project_name ? (
            <Card>
              <CardHeader title="Related project and tenders" description={t.project_name ? `Project: ${t.project_name}` : undefined} />
              <CardBody className="space-y-1 text-sm">
                {t.project_uuid ? <p><Link className="text-accent hover:underline" href={`/projects/${t.project_uuid}`}>Open project record</Link></p> : null}
                {d.related.map((r) => <p key={r.id} className="flex items-center gap-2"><TenderStatusBadge status={r.status} /><Link className="hover:text-accent" href={`/tenders/${r.id}`}>{r.title}</Link></p>)}
              </CardBody>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <MatchPanel m={d.match ?? null} profileEmpty={d.profileEmpty} />
          <Card>
            <CardHeader title="Eligibility" description="Rule-based check of quoted requirements against confirmed profile facts. Decision support, not a legal guarantee." />
            <CardBody className="text-sm">
              {d.elig ? (
                <div className="space-y-2">
                  <p><Badge tone={d.elig.status === "eligible" ? "accent" : d.elig.status === "not_eligible" ? "danger" : "warning"}>{humanize(d.elig.status)}</Badge> <span className="text-xs text-muted">{formatDate(d.elig.created_at, { time: true })} by {d.elig.by}</span></p>
                  <ul className="space-y-1.5">{(d.elig.checks as { key: string; label: string; status: string; note: string; tenderEvidence: string | null; profileEvidence: string | null }[]).map((c) => (
                    <li key={c.key} className="rounded border border-border p-2 text-xs">
                      <p className="font-semibold">{c.label}: <span className={c.status === "met" ? "text-emerald-700 dark:text-emerald-300" : c.status === "not_met" ? "text-orange-700" : "text-muted"}>{humanize(c.status)}</span></p>
                      {c.tenderEvidence ? <blockquote className="mt-1 border-l-2 border-border pl-2 text-muted">{c.tenderEvidence}</blockquote> : null}
                      {c.profileEvidence ? <p className="mt-1">Profile: {c.profileEvidence}</p> : null}
                      {c.note ? <p className="mt-1 text-muted">{c.note}</p> : null}
                    </li>
                  ))}</ul>
                </div>
              ) : <p className="text-muted">Not assessed yet. Use “Run eligibility”.</p>}
            </CardBody>
          </Card>
          {d.amendments.length || d.versions.length ? (
            <Card>
              <CardHeader title="Change history" description="Amendments, extensions and cancellations detected across collections." />
              <CardBody>
                <ol className="space-y-2 text-xs">
                  {d.amendments.map((a) => (
                    <li key={a.id} className="border-l-2 border-accent pl-2">
                      <p className="font-semibold">{humanize(a.amendment_type)} <span className="font-normal text-muted">· detected {formatDate(a.detected_at, { time: true })}</span></p>
                      {a.previous_deadline_at || a.new_deadline_at ? <p>Deadline {formatDate(a.previous_deadline_at)} → {formatDate(a.new_deadline_at)}</p> : null}
                      {a.description ? <p className="text-muted">{a.description}</p> : null}
                    </li>
                  ))}
                  {d.versions.map((v) => <li key={v.version} className="border-l-2 border-border pl-2 text-muted">v{v.version} {humanize(v.change_type)} · {(v.changed_fields ?? []).join(", ")} · {formatDate(v.detected_at, { time: true })}</li>)}
                </ol>
              </CardBody>
            </Card>
          ) : null}
          <div id="comments" className="scroll-mt-20"><NotesPanel relatedType="tender" relatedId={id} /></div>
        </div>
      </div>
    </div>
  );
}
