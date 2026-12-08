import Link from "next/link";
import { countryShapes, MAP_HEIGHT, MAP_WIDTH } from "@/lib/geo/world";
import { formatNumber } from "@/lib/utils";

/** Server-rendered choropleth. Counts come from collected records only (not market totals). */
export function WorldMap({ counts, hrefFor, label, className }: { counts: Record<string, number>; hrefFor?: (code: string) => string; label: string; className?: string }) {
  const shapes = countryShapes();
  const max = Math.max(1, ...Object.values(counts));
  const fill = (n: number) => {
    if (!n) return "var(--surface-2)";
    const t = Math.sqrt(n / max);
    return `color-mix(in srgb, #16a36b ${Math.round(18 + t * 82)}%, var(--surface-2))`;
  };
  return (
    <figure className={className}>
      <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} role="img" aria-label={label} className="h-auto w-full">
        {shapes.map((s, i) => {
          const n = counts[s.code] ?? 0;
          const path = <path d={s.d} fill={fill(n)} stroke="var(--border)" strokeWidth={0.5} fillRule="evenodd"><title>{`${s.name}: ${formatNumber(n)}`}</title></path>;
          return n && hrefFor && s.code ? <Link key={i} href={hrefFor(s.code)} aria-label={`${s.name}: ${n}`}>{path}</Link> : <g key={i}>{path}</g>;
        })}
      </svg>
      <figcaption className="mt-2 flex items-center gap-2 text-[11px] text-muted">
        <span>Fewer</span>
        <span className="h-2 w-24 rounded" style={{ background: "linear-gradient(90deg, color-mix(in srgb, #16a36b 18%, var(--surface-2)), #16a36b)" }} />
        <span>More ({formatNumber(max)} max)</span>
      </figcaption>
    </figure>
  );
}
