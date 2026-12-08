import { cn } from "@/lib/utils";

const tones = {
  neutral: "bg-surface-2 text-muted border-border",
  accent: "bg-emerald-500/10 text-emerald-700 border-emerald-500/25 dark:text-emerald-300",
  info: "bg-blue-500/10 text-blue-700 border-blue-500/25 dark:text-blue-300",
  warning: "bg-amber-500/10 text-amber-800 border-amber-500/30 dark:text-amber-300",
  danger: "bg-orange-600/10 text-orange-800 border-orange-600/30 dark:text-orange-300",
  navy: "bg-navy-800 text-white border-navy-700",
} as const;
export type BadgeTone = keyof typeof tones;

export function Badge({ tone = "neutral", className, children, title }: { tone?: BadgeTone; className?: string; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold leading-4 whitespace-nowrap", tones[tone], className)}>
      {children}
    </span>
  );
}
