import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/states";
import { ScoreBar } from "@/components/data/display";
import { formatDate, humanize } from "@/lib/utils";
import { PLAYBOOKS, type Route } from "@/lib/matching/advice";

type Comp = { key: string; label: string; score: number; weight: number; evidence: string[]; missing: string[] };
export type MatchRow = {
  total_score: number; direct_bid_score: number | null; subcontract_score: number | null; jv_score: number | null; supply_score: number | null; best_route: string;
  component_scores: Comp[]; strengths: string[] | null; risks: string[] | null; missing_information: string[] | null; recommended_action: string | null;
  eligibility_status: string; disqualified: boolean; disqualification_reasons: string[] | null; computed_at: string; engine_version: string; profile_version: number;
  user_status?: string | null; assigned_to?: string | null;
};

const ROUTES: [keyof MatchRow, string][] = [["direct_bid_score", "Direct bid"], ["subcontract_score", "Subcontracting"], ["jv_score", "JV / consortium"], ["supply_score", "Equipment supply"]];

export function MatchPanel({ m, profileEmpty }: { m: MatchRow | null; profileEmpty: boolean }) {
  if (!m) {
    return (
      <Card>
        <CardHeader title="NIKSOL match" />
        <CardBody><p className="text-sm text-muted">Not scored: this record is below the energy relevance threshold. Save it to score it on demand.</p></CardBody>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader title="NIKSOL match" description={`Explainable fit against the verified company profile (v${m.profile_version}). Not a probability of winning.`}
        action={m.disqualified ? <Badge tone="danger">Excluded</Badge> : <span className="tabular text-2xl font-bold">{Math.round(m.total_score)}<span className="text-sm text-muted">/100</span></span>} />
      <CardBody className="space-y-4">
        {profileEmpty ? <Notice tone="warning">The company capability profile is mostly unknown, so capability, eligibility and experience earn no credit. Complete and confirm the profile for meaningful scores.</Notice> : null}
        {m.disqualified ? <Notice tone="danger"><p className="font-semibold">Disqualified</p><ul className="list-disc pl-4">{(m.disqualification_reasons ?? []).map((r) => <li key={r}>{r}</li>)}</ul></Notice> : null}
        <div className="grid grid-cols-2 gap-2">
          {ROUTES.map(([k, l]) => (
            <div key={k} className="rounded-md border border-border px-3 py-2">
              <p className="text-[11px] font-semibold text-muted">{l}{m.best_route === { direct_bid_score: "direct_bid", subcontract_score: "subcontract", jv_score: "jv", supply_score: "supply" }[k as string] ? " · best route" : ""}</p>
              {m[k] === null ? <p className="text-xs text-muted">Not applicable</p> : <ScoreBar value={m[k] as number} />}
            </div>
          ))}
        </div>
        <div>
          <p className="mb-1 text-xs font-bold">Score breakdown</p>
          <ul className="space-y-2">
            {m.component_scores.map((c) => (
              <li key={c.key} className="rounded-md border border-border p-2">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-semibold">{c.label} <span className="text-xs font-normal text-muted">weight {Math.round(c.weight)}%</span></span>
                  <ScoreBar value={c.score} />
                </div>
                {c.evidence.length ? <ul className="mt-1 list-disc pl-4 text-xs text-muted">{c.evidence.map((e) => <li key={e}>{e}</li>)}</ul> : null}
                {c.missing.length ? <ul className="mt-1 text-xs text-amber-700 dark:text-amber-300">{c.missing.map((e) => <li key={e}>Missing: {e}</li>)}</ul> : null}
              </li>
            ))}
          </ul>
        </div>
        <div className="grid gap-3 text-xs sm:grid-cols-2">
          <div><p className="mb-1 font-bold">Strengths</p>{m.strengths?.length ? <ul className="list-disc pl-4">{m.strengths.map((s) => <li key={s}>{s}</li>)}</ul> : <p className="text-muted">None identified</p>}</div>
          <div><p className="mb-1 font-bold">Risks</p>{m.risks?.length ? <ul className="list-disc pl-4">{m.risks.map((s) => <li key={s}>{s}</li>)}</ul> : <p className="text-muted">None identified</p>}</div>
        </div>
        <div className="rounded-md bg-surface-2 p-3 text-sm">
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Recommended next action</p>
          <p className="mt-1">{m.recommended_action}</p>
          {PLAYBOOKS[m.best_route as Route] ? (
            <details className="mt-2 group">
              <summary className="cursor-pointer text-xs font-semibold text-emerald-700 dark:text-emerald-300">{PLAYBOOKS[m.best_route as Route].title}</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs">{PLAYBOOKS[m.best_route as Route].steps.map((s) => <li key={s}>{s}</li>)}</ol>
            </details>
          ) : null}
          <p className="mt-2 text-xs text-muted">Eligibility: <strong>{humanize(m.eligibility_status)}</strong> · computed {formatDate(m.computed_at, { time: true })} · {m.engine_version}</p>
        </div>
      </CardBody>
    </Card>
  );
}
