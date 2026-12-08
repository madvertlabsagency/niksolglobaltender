"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { saveProfile } from "@/lib/actions/profile";

type Country = { code: string; name: string };
type P = Record<string, unknown> & { field_provenance: Record<string, { status: string }> | null };

const FACTS: [string, string, "text" | "number" | "url" | "country" | "year" | "textarea" | "currency" | "money", string?][] = [
  ["legal_name", "Legal name", "text"], ["trading_name", "Trading name", "text"], ["website", "Official website", "url"],
  ["headquarters_country", "Headquarters country", "country"], ["headquarters_city", "Headquarters city", "text"], ["year_established", "Year established", "year"],
  ["employee_count", "Employees", "number"], ["engineering_staff_count", "Engineering staff", "number"], ["installed_solar_capacity_mw", "Installed solar capacity (MW)", "number"],
  ["largest_project_mw", "Largest single project (MW)", "number"], ["annual_turnover", "Annual turnover", "money", "turnover_currency"], ["turnover_year", "Turnover year", "year"],
  ["max_bid_security", "Maximum bid security capacity", "money", "bid_security_currency"],
];

function StatusSelect({ name, value }: { name: string; value: string }) {
  return (
    <select name={`prov:${name}`} defaultValue={value} aria-label="Verification status" className="h-7 rounded border border-border bg-surface-2 px-1 text-[10px] font-semibold">
      <option value="confirmed">Verified</option><option value="claimed_unverified">Unverified</option><option value="unknown">Unknown</option>
    </select>
  );
}

export function ProfileForm({ p, countries, canEdit }: { p: P; countries: Country[]; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const prov = p.field_provenance ?? {};
  const st = (k: string) => prov[k]?.status ?? (p[k] === null || p[k] === undefined ? "unknown" : "claimed_unverified");
  const [targets, setTargets] = useState<string[]>(((p.target_countries as string[]) ?? []).map((c) => c.trim()));
  const [geo, setGeo] = useState<string[]>(((p.geographic_experience as string[]) ?? []).map((c) => c.trim()));
  const submit = (fd: FormData) => start(async () => {
    const get = (k: string) => String(fd.get(k) ?? "");
    const provenance: Record<string, string> = {};
    for (const [k, v] of fd.entries()) if (k.startsWith("prov:")) provenance[k.slice(5)] = String(v);
    const r = await saveProfile({
      ...Object.fromEntries(FACTS.map(([k]) => [k, get(k)])), turnover_currency: get("turnover_currency"), bid_security_currency: get("bid_security_currency"),
      description: get("description"), preferred_project_min: get("preferred_project_min"), preferred_project_max: get("preferred_project_max"), preferred_project_currency: get("preferred_project_currency"),
      existing_partnerships: get("existing_partnerships"), equipment_supply_notes: get("equipment_supply_notes"), target_countries: targets, geographic_experience: geo,
      utility_scale_experience: get("utility_scale_experience"), commercial_experience: get("commercial_experience"), industrial_experience: get("industrial_experience"),
      shariah_screening_enabled: fd.get("shariah_screening_enabled") === "on", provenance,
    });
    if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error);
  });
  const CountryPicker = ({ value, set, label }: { value: string[]; set: (v: string[]) => void; label: string }) => (
    <div>
      <Label>{label}</Label>
      <div className="flex flex-wrap gap-1.5 rounded-md border border-border bg-surface p-2">
        {value.map((c) => (
          <button type="button" key={c} disabled={!canEdit} onClick={() => set(value.filter((x) => x !== c))} className="inline-flex items-center gap-1 rounded bg-surface-2 px-1.5 py-0.5 text-xs hover:line-through">
            <span className={`fi fi-${c.toLowerCase()}`} aria-hidden /> {countries.find((x) => x.code === c)?.name ?? c} ×
          </button>
        ))}
        {canEdit ? (
          <select aria-label={`Add to ${label}`} value="" onChange={(e) => e.target.value && set([...value, e.target.value])} className="h-6 rounded border border-dashed border-border bg-transparent px-1 text-xs">
            <option value="">+ Add country</option>
            {countries.filter((c) => !value.includes(c.code)).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        ) : null}
      </div>
    </div>
  );
  return (
    <form action={submit} className="space-y-5">
      <fieldset disabled={!canEdit} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {FACTS.map(([k, label, type, curKey]) => (
          <div key={k}>
            <div className="mb-1 flex items-center justify-between gap-2"><Label htmlFor={k} className="mb-0">{label}</Label><StatusSelect name={k} value={st(k)} /></div>
            {type === "country" ? (
              <Select id={k} name={k} defaultValue={(p[k] as string)?.trim() ?? ""}><option value="">Unknown</option>{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</Select>
            ) : type === "money" ? (
              <div className="flex gap-2"><Input id={k} name={k} inputMode="decimal" defaultValue={(p[k] as number) ?? ""} placeholder="Unknown" /><Input name={curKey} defaultValue={(p[curKey!] as string)?.trim() ?? ""} placeholder="PKR" maxLength={3} className="w-20 uppercase" aria-label={`${label} currency`} /></div>
            ) : (
              <Input id={k} name={k} type={type === "url" ? "url" : type === "number" || type === "year" ? "number" : "text"} step="any" defaultValue={(p[k] as string) ?? ""} placeholder="Unknown" />
            )}
          </div>
        ))}
        {(["utility_scale_experience", "commercial_experience", "industrial_experience"] as const).map((k) => (
          <div key={k}>
            <Label htmlFor={k}>{{ utility_scale_experience: "Utility-scale experience", commercial_experience: "Commercial experience", industrial_experience: "Industrial experience" }[k]}</Label>
            <Select id={k} name={k} defaultValue={(p[k] as string) ?? "unknown"}><option value="unknown">Unknown</option><option value="confirmed">Yes — verified</option><option value="claimed_unverified">Yes — not yet verified</option><option value="not_available">No</option></Select>
          </div>
        ))}
      </fieldset>
      <fieldset disabled={!canEdit} className="grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2"><Label htmlFor="description">Company description</Label><Textarea id="description" name="description" defaultValue={(p.description as string) ?? ""} placeholder="Unknown — describe NIKSOL in your own verified words" /></div>
        <CountryPicker value={targets} set={setTargets} label="Target markets (preference)" />
        <div>
          <div className="mb-1 flex items-center justify-between"><Label className="mb-0">Countries with delivered projects</Label><StatusSelect name="geographic_experience" value={st("geographic_experience")} /></div>
          <CountryPicker value={geo} set={setGeo} label="" />
        </div>
        <div>
          <Label>Preferred project size</Label>
          <div className="flex gap-2">
            <Input name="preferred_project_min" inputMode="decimal" defaultValue={(p.preferred_project_min as number) ?? ""} placeholder="Min" aria-label="Minimum project size" />
            <Input name="preferred_project_max" inputMode="decimal" defaultValue={(p.preferred_project_max as number) ?? ""} placeholder="Max" aria-label="Maximum project size" />
            <Input name="preferred_project_currency" defaultValue={(p.preferred_project_currency as string)?.trim() ?? ""} placeholder="USD" maxLength={3} className="w-20 uppercase" aria-label="Currency" />
          </div>
        </div>
        <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" name="shariah_screening_enabled" defaultChecked={!!p.shariah_screening_enabled} /> Apply Shariah screening to opportunities</label>
        <div><Label htmlFor="existing_partnerships">Existing partnerships</Label><Textarea id="existing_partnerships" name="existing_partnerships" defaultValue={(p.existing_partnerships as string) ?? ""} /></div>
        <div><Label htmlFor="equipment_supply_notes">Equipment supply capabilities</Label><Textarea id="equipment_supply_notes" name="equipment_supply_notes" defaultValue={(p.equipment_supply_notes as string) ?? ""} /></div>
      </fieldset>
      {canEdit ? <Button type="submit" disabled={pending}>{pending ? "Saving and re-scoring…" : "Save profile"}</Button> : null}
    </form>
  );
}
