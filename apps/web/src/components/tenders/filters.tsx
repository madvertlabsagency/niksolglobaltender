import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { NOTICE_KINDS, type FilterOptions } from "@/lib/queries/options";
import { TENDER_STATUSES, type TenderFilters } from "@/lib/queries/tenders";
import { humanize } from "@/lib/utils";

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1">{<Label className="mb-0 text-[11px] uppercase tracking-wide text-muted">{label}</Label>}{children}</div>;
}

export function TenderFiltersForm({ f, options, basePath = "/tenders", hidden = {} }: { f: TenderFilters; options: FilterOptions; basePath?: string; hidden?: Record<string, string> }) {
  const sel = (v?: string) => v ?? "";
  return (
    <form action={basePath} className="space-y-3 text-sm" aria-label="Tender filters">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Group label="Search">
        <Input name="q" defaultValue={f.q} placeholder='solar AND (EPC OR inverter) -street' aria-label="Search query" />
        <div className="flex gap-3 pt-1 text-xs">
          <label className="flex items-center gap-1"><input type="radio" name="mode" value="boolean" defaultChecked={f.mode !== "nl"} /> Keyword / boolean</label>
          <label className="flex items-center gap-1"><input type="radio" name="mode" value="nl" defaultChecked={f.mode === "nl"} /> Natural language</label>
        </div>
      </Group>
      <Group label="Country">
        <Select name="country" defaultValue={sel(f.country)}>
          <option value="">All countries</option>
          {options.countries.map((c) => <option key={c.code} value={c.code}>{c.name}{c.tier ? ` · T${c.tier}` : ""}</option>)}
        </Select>
      </Group>
      <Group label="Region">
        <Select name="region" defaultValue={sel(f.region)}><option value="">All regions</option>{options.regions.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}</Select>
      </Group>
      <Group label="Industry">
        <Select name="industry" defaultValue={sel(f.industry)}><option value="">All industries</option>{options.industries.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}</Select>
      </Group>
      <Group label="Status">
        <Select name="status" defaultValue={sel(f.status)}>
          <option value="">Any status</option>
          <option value="upcoming,published,open,amended,closing_soon">Active (open for bids or upcoming)</option>
          {TENDER_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </Select>
      </Group>
      <Group label="Notice type">
        <Select name="kind" defaultValue={sel(f.kind)}><option value="">All notice types</option>{NOTICE_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
      </Group>
      <Group label="Funding organization">
        <Select name="funder" defaultValue={sel(f.funder)}><option value="">Any funder</option>{options.funders.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}</Select>
      </Group>
      {options.categories.length ? (
        <Group label="Procurement category">
          <Select name="category" defaultValue={sel(f.category)}><option value="">Any category</option>{options.categories.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}</Select>
        </Group>
      ) : null}
      <Group label="Estimated value (USD, converted)">
        <div className="flex gap-2">
          <Input name="min_usd" inputMode="numeric" defaultValue={f.min_usd} placeholder="Min" aria-label="Minimum USD" />
          <Input name="max_usd" inputMode="numeric" defaultValue={f.max_usd} placeholder="Max" aria-label="Maximum USD" />
        </div>
        <Input name="currency" defaultValue={f.currency} placeholder="Original currency, e.g. ZAR" maxLength={3} aria-label="Currency" />
      </Group>
      <Group label="Published">
        <div className="grid gap-1.5"><Input type="date" name="pub_from" defaultValue={f.pub_from} aria-label="Published from" /><Input type="date" name="pub_to" defaultValue={f.pub_to} aria-label="Published to" /></div>
      </Group>
      <Group label="Closing">
        <div className="grid gap-1.5"><Input type="date" name="dl_from" defaultValue={f.dl_from} aria-label="Closing from" /><Input type="date" name="dl_to" defaultValue={f.dl_to} aria-label="Closing to" /></div>
      </Group>
      <Group label="Procurement method">
        <Input name="method" defaultValue={f.method} placeholder="e.g. open, NCB, ICB, QCBS" />
      </Group>
      <Group label="Bidding scope">
        <Select name="scope" defaultValue={sel(f.scope)}><option value="">Any</option><option value="international">International</option><option value="national">National / local</option></Select>
      </Group>
      <Group label="NIKSOL match">
        <div className="flex gap-2">
          <Select name="eligibility" defaultValue={sel(f.eligibility)} aria-label="Eligibility status">
            <option value="">Any eligibility</option>
            {["eligible", "likely_eligible", "needs_review", "not_eligible", "unknown"].map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
          </Select>
          <Input name="min_score" inputMode="numeric" defaultValue={f.min_score} placeholder="Min score" aria-label="Minimum match score" className="w-24" />
        </div>
      </Group>
      <Group label="Source">
        <Select name="source" defaultValue={sel(f.source)}><option value="">All sources</option>{options.sources.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</Select>
      </Group>
      <Group label="Language">
        <Select name="language" defaultValue={sel(f.language)}><option value="">Any</option><option value="en">English</option><option value="fr">French</option><option value="es">Spanish</option><option value="pt">Portuguese</option><option value="ar">Arabic</option><option value="ru">Russian</option></Select>
      </Group>
      <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" name="relevant" value="all" defaultChecked={f.relevant === "all"} /> Include records below the energy relevance threshold
      </label>
      {f.sort ? <input type="hidden" name="sort" value={f.sort} /> : null}
      {f.view ? <input type="hidden" name="view" value={f.view} /> : null}
      <div className="flex gap-2 pt-1">
        <Button type="submit" size="sm" className="flex-1">Apply filters</Button>
        <Button asChild variant="secondary" size="sm"><Link href={basePath}>Reset</Link></Button>
      </div>
    </form>
  );
}
