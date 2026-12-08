import { requireContext } from "@/lib/auth/session";
import { withUser } from "@/lib/db";
import { can } from "@/lib/rbac";
import { EFFECTIVE_STATUS } from "@/lib/queries/tenders";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/states";
import { ServicesPicker, type Service } from "@/components/profile/services-picker";
import { ProfileForm } from "@/components/profile/profile-form";
import { StrategyForm, type StrategyValue } from "@/components/profile/strategy-form";
import { CertificationsEditor, ExclusionsEditor, ReferencesEditor } from "@/components/profile/profile-lists";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Company capability profile" };

const GROUPS: [string, string[]][] = [
  ["Solar & renewable projects", ["solar_epc", "utility_solar", "commercial_solar", "industrial_solar", "rooftop_solar", "pv_systems", "hybrid_renewable", "mini_grid", "microgrid", "bess", "solar_street_lighting", "solar_water_pumping", "rural_electrification", "renewable_energy", "energy_efficiency"]],
  ["Engineering & services", ["epc_general", "electrical_engineering", "engineering_consultancy", "feasibility_studies", "project_management", "commissioning_testing", "om", "mep_works", "civil_works", "technical_manpower"]],
  ["Equipment supply", ["pv_module_supply", "inverter_supply", "electrical_equipment_supply"]],
  ["Power infrastructure", ["power_infrastructure", "substations", "transmission", "distribution"]],
];

export default async function CompanyProfilePage() {
  const ctx = await requireContext();
  const orgId = ctx.org.organization_id;
  const d = await withUser(ctx.user.id, async (tx) => {
    const [profile] = await tx`select * from public.company_profiles where organization_id = ${orgId}`;
    const services = await tx`
      select i.code, i.name, cc.status::text as status, cc.evidence, cc.max_capacity_mw,
        (select count(*)::int from public.tenders t where t.duplicate_of is null and t.is_demo = false and i.code = any(t.industries)
           and ${tx.unsafe(EFFECTIVE_STATUS())} in ('open', 'closing_soon', 'published', 'amended', 'upcoming')) as leads,
        (select count(*)::int from public.contract_awards a where a.duplicate_of is null and i.code = any(a.industries) and a.award_date > current_date - 365) as awards
      from public.industries i left join public.company_capabilities cc on cc.capability_code = i.code and cc.organization_id = ${orgId}
      order by i.sort_order`;
    const countries = await tx`select code, name from public.countries order by name`;
    const [exclusions, refs, certs] = await Promise.all([
      tx`select * from public.company_exclusions where organization_id = ${orgId} order by created_at`,
      tx`select * from public.company_project_references where organization_id = ${orgId} order by year_completed desc nulls last`,
      tx`select * from public.company_certifications where organization_id = ${orgId} order by name`,
    ]);
    return { profile, services, countries: countries.map((c) => ({ code: (c.code as string).trim(), name: c.name as string })), exclusions, refs, certs };
  });
  const canEdit = can(ctx.role, "profile.edit", ctx.user.is_platform_admin);
  const services: Service[] = d.services.map((s) => ({ ...(s as unknown as Service), group: GROUPS.find(([, codes]) => codes.includes(s.code))?.[0] ?? "Other" }));
  const p = d.profile ?? { field_provenance: {} };
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Intelligence Tools" title="Company capability profile"
        description="What NIKSOL offers and can prove. Like a services profile on a marketplace: pick your services and every tender and award is matched against them. Only verified facts count fully; nothing is assumed." />
      {!canEdit ? <Notice tone="info">Read-only: only administrators and business development managers can edit the company profile.</Notice> : null}
      <div className="flex flex-wrap gap-4 text-xs text-muted">
        <span>Profile version {p.version ?? 0}</span><span>Completeness {Math.round(Number(p.completeness ?? 0))}%</span>
        {p.updated_at ? <span>Last updated {formatDate(p.updated_at, { time: true })}</span> : null}
      </div>
      <Card>
        <CardHeader title="Bidding strategy" description="How NIKSOL chooses its route on each tender. The matching engine uses this to recommend direct bid, JV, subcontracting or supply." />
        <CardBody><StrategyForm value={{ home_direct: false, foreign_prime_requires_jv: false, subcontracting_open: true, supply_open: true, ...((p.bidding_strategy as object) ?? {}) } as StrategyValue} hq={(p.headquarters_country as string | null)?.trim() ?? null} canEdit={canEdit} /></CardBody>
      </Card>
      <Card>
        <CardHeader title="Services NIKSOL offers" description="Tick each service you offer. Live counts show how many open tenders and recent awards need it. Verify a service with evidence to earn full matching credit." />
        <CardBody><ServicesPicker services={services} canEdit={canEdit} /></CardBody>
      </Card>
      <Card>
        <CardHeader title="Company facts" description="Every fact carries a status. Unknown stays unknown — leave a field empty rather than estimating." />
        <CardBody><ProfileForm p={p as never} countries={d.countries} canEdit={canEdit} /></CardBody>
      </Card>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Project references" description="Completed projects. Verified references drive experience scores and eligibility checks." />
          <CardBody><ReferencesEditor rows={d.refs as never} services={services} countries={d.countries} canEdit={canEdit} /></CardBody>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Certifications and registrations" />
            <CardBody><CertificationsEditor rows={d.certs as never} countries={d.countries} canEdit={canEdit} /></CardBody>
          </Card>
          <Card>
            <CardHeader title="Ethical and Shariah exclusions" description="Explicit exclusions override any match score: excluded opportunities are never recommended." />
            <CardBody><ExclusionsEditor rows={d.exclusions as never} canEdit={canEdit} /></CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
