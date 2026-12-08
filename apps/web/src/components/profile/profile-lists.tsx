"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { addCertification, addExclusion, addReference, removeCertification, removeExclusion, removeReference } from "@/lib/actions/profile";
import { humanize } from "@/lib/utils";

type R = Record<string, any>;
function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, form?: HTMLFormElement | null) => start(async () => {
    const r = await fn();
    if (r.ok) { toast.success(r.message); form?.reset(); router.refresh(); } else toast.error(r.error);
  });
  return { pending, run };
}

export function ExclusionsEditor({ rows, canEdit }: { rows: R[]; canEdit: boolean }) {
  const { pending, run } = useRun();
  return (
    <div className="space-y-3">
      <ul className="space-y-1.5">
        {rows.length ? rows.map((e) => (
          <li key={e.id} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
            {e.is_shariah ? <Badge tone="info">Shariah</Badge> : <Badge>Ethical</Badge>}
            <span className="text-xs text-muted">{humanize(e.exclusion_type)}</span>
            <span className="font-semibold">{e.value}</span>
            {e.reason ? <span className="truncate text-xs text-muted">— {e.reason}</span> : null}
            {canEdit ? <button className="ml-auto text-muted hover:text-orange-600" onClick={() => run(() => removeExclusion(e.id))} aria-label={`Remove ${e.value}`}><Trash2 className="size-4" /></button> : null}
          </li>
        )) : <li className="text-sm text-muted">No exclusions. Opportunities matching an exclusion are marked “Excluded” regardless of score.</li>}
      </ul>
      {canEdit ? (
        <form className="grid gap-2 md:grid-cols-[160px_1fr_1fr_auto_auto]" onSubmit={(ev) => { ev.preventDefault(); const f = ev.currentTarget; const fd = new FormData(f);
          run(() => addExclusion({ type: String(fd.get("type")), value: String(fd.get("value")), reason: String(fd.get("reason") ?? ""), isShariah: fd.get("shariah") === "on" }), f); }}>
          <Select name="type" aria-label="Exclusion type">
            <option value="financing_structure">Financing structure</option><option value="keyword">Keyword</option><option value="industry">Industry code</option>
            <option value="country">Country code</option><option value="funding_organization">Funder code</option><option value="procuring_entity">Procuring entity</option>
          </Select>
          <Input name="value" required minLength={2} placeholder="e.g. interest-bearing, alcohol, tobacco" aria-label="Excluded value" />
          <Input name="reason" placeholder="Reason (optional)" aria-label="Reason" />
          <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="shariah" defaultChecked /> Shariah</label>
          <Button size="sm" type="submit" disabled={pending}>Add</Button>
        </form>
      ) : null}
    </div>
  );
}

export function ReferencesEditor({ rows, services, countries, canEdit }: { rows: R[]; services: { code: string; name: string }[]; countries: { code: string; name: string }[]; canEdit: boolean }) {
  const { pending, run } = useRun();
  return (
    <div className="space-y-3">
      {rows.length ? (
        <ul className="divide-y divide-border rounded-md border border-border">
          {rows.map((r) => (
            <li key={r.id} className="flex items-start gap-3 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{r.project_name} {r.capacity_mw ? <span className="font-normal text-muted">· {r.capacity_mw} MW</span> : null}</p>
                <p className="text-xs text-muted">{[r.client_name, r.country_code, r.year_completed, humanize(r.role), humanize(r.segment)].filter(Boolean).join(" · ")}</p>
                <p className="text-xs">{(r.capability_codes ?? []).map((c: string) => services.find((s) => s.code === c)?.name ?? c).join(", ")}</p>
              </div>
              <Badge tone={r.status === "confirmed" ? "accent" : "warning"}>{r.status === "confirmed" ? "Verified" : "Unverified"}</Badge>
              {canEdit ? <button className="text-muted hover:text-orange-600" onClick={() => run(() => removeReference(r.id))} aria-label="Remove reference"><Trash2 className="size-4" /></button> : null}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">No project references yet. Verified references raise experience scores and support eligibility checks.</p>}
      {canEdit ? (
        <form className="grid gap-2 rounded-md border border-dashed border-border p-3 md:grid-cols-4" onSubmit={(ev) => { ev.preventDefault(); const f = ev.currentTarget; const fd = new FormData(f);
          run(() => addReference({ project_name: fd.get("project_name"), client_name: fd.get("client_name"), country_code: fd.get("country_code"), year_completed: fd.get("year_completed"),
            capacity_mw: fd.get("capacity_mw"), contract_value: fd.get("contract_value"), currency: fd.get("currency"), role: fd.get("role"), segment: fd.get("segment"),
            capability_codes: fd.getAll("capability_codes").map(String), description: fd.get("description"), status: fd.get("status") }), f); }}>
          <Input name="project_name" required placeholder="Project name" className="md:col-span-2" aria-label="Project name" />
          <Input name="client_name" placeholder="Client" aria-label="Client" />
          <Select name="country_code" aria-label="Country"><option value="">Country</option>{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</Select>
          <Input name="year_completed" type="number" placeholder="Year completed" aria-label="Year completed" />
          <Input name="capacity_mw" type="number" step="any" placeholder="Capacity (MW)" aria-label="Capacity MW" />
          <Input name="contract_value" inputMode="decimal" placeholder="Contract value" aria-label="Contract value" />
          <Input name="currency" maxLength={3} placeholder="Currency" className="uppercase" aria-label="Currency" />
          <Select name="role" aria-label="Role"><option value="epc">EPC contractor</option><option value="subcontractor">Subcontractor</option><option value="supplier">Supplier</option><option value="consultant">Consultant</option><option value="jv_partner">JV partner</option><option value="om_provider">O&amp;M provider</option></Select>
          <Select name="segment" aria-label="Segment"><option value="commercial">Commercial</option><option value="industrial">Industrial</option><option value="utility_scale">Utility-scale</option><option value="residential">Residential</option><option value="off_grid">Off-grid</option><option value="other">Other</option></Select>
          <Select name="status" aria-label="Verification"><option value="claimed_unverified">Unverified</option><option value="confirmed">Verified (documents on file)</option></Select>
          <select name="capability_codes" multiple aria-label="Services delivered" className="h-24 rounded-md border border-border bg-surface px-2 text-xs md:col-span-2">
            {services.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
          <Input name="description" placeholder="Short scope description" className="md:col-span-2" aria-label="Description" />
          <Button size="sm" type="submit" disabled={pending} className="md:col-span-4 md:justify-self-start">Add reference</Button>
        </form>
      ) : null}
    </div>
  );
}

export function CertificationsEditor({ rows, countries, canEdit }: { rows: R[]; countries: { code: string; name: string }[]; canEdit: boolean }) {
  const { pending, run } = useRun();
  return (
    <div className="space-y-3">
      {rows.length ? (
        <ul className="space-y-1.5">
          {rows.map((c) => (
            <li key={c.id} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
              <span className="font-semibold">{c.name}</span><span className="text-xs text-muted">{humanize(c.certification_type)}{c.issuing_body ? ` · ${c.issuing_body}` : ""}{c.valid_until ? ` · valid until ${String(c.valid_until).slice(0, 10)}` : ""}</span>
              <Badge tone={c.status === "confirmed" ? "accent" : "warning"} className="ml-auto">{c.status === "confirmed" ? "Verified" : "Unverified"}</Badge>
              {canEdit ? <button className="text-muted hover:text-orange-600" onClick={() => run(() => removeCertification(c.id))} aria-label="Remove"><Trash2 className="size-4" /></button> : null}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">No certifications or registrations recorded (e.g. ISO 9001, PEC registration, AEDB certification).</p>}
      {canEdit ? (
        <form className="grid gap-2 md:grid-cols-4" onSubmit={(ev) => { ev.preventDefault(); const f = ev.currentTarget; const fd = new FormData(f);
          run(() => addCertification({ name: fd.get("name"), certification_type: fd.get("certification_type"), issuing_body: fd.get("issuing_body"), reference_number: fd.get("reference_number"), country_code: fd.get("country_code"), valid_until: fd.get("valid_until"), status: fd.get("status") }), f); }}>
          <Input name="name" required placeholder="Name, e.g. ISO 9001" aria-label="Certification name" />
          <Select name="certification_type" aria-label="Type"><option value="certification">Certification</option><option value="registration">Registration</option><option value="license">Licence</option><option value="prequalification">Prequalification</option><option value="membership">Membership</option></Select>
          <Input name="issuing_body" placeholder="Issuing body" aria-label="Issuing body" />
          <Input name="reference_number" placeholder="Reference no." aria-label="Reference number" />
          <Select name="country_code" aria-label="Country"><option value="">Country</option>{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</Select>
          <Input name="valid_until" type="date" aria-label="Valid until" />
          <Select name="status" aria-label="Verification"><option value="claimed_unverified">Unverified</option><option value="confirmed">Verified (certificate on file)</option></Select>
          <Button size="sm" type="submit" disabled={pending}>Add</Button>
        </form>
      ) : null}
    </div>
  );
}
