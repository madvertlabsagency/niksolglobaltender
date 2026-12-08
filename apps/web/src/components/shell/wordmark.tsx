import { cn } from "@/lib/utils";
import { NiksolMark } from "./niksol-mark";

/** NIKSOL mark + product name "NIKSOL INTELLIGENCE". */
export function Wordmark({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <NiksolMark className="size-8 drop-shadow-[0_2px_6px_rgba(255,170,40,0.25)]" />
      {compact ? null : (
        <span className="leading-none">
          <span className="block text-[14px] font-extrabold tracking-[0.16em] text-white">NIKSOL</span>
          <span className="mt-0.5 block bg-gradient-to-r from-amber-300 to-orange-400 bg-clip-text text-[9.5px] font-bold tracking-[0.24em] text-transparent">INTELLIGENCE</span>
        </span>
      )}
    </span>
  );
}
