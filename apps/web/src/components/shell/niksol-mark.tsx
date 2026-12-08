import { useId } from "react";
import { cn } from "@/lib/utils";

/** NIKSOL Energy hexagon "S" mark (vector rendition of the logo supplied by NIKSOL). */
export function NiksolMark({ className, title = "NIKSOL Energy" }: { className?: string; title?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 100 100" className={cn("shrink-0", className)} role="img" aria-label={title}>
      <defs>
        <linearGradient id={`b${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2F80ED" />
          <stop offset="1" stopColor="#3A2FC9" />
        </linearGradient>
        <linearGradient id={`o${id}`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFC531" />
          <stop offset="1" stopColor="#FF8A1E" />
        </linearGradient>
      </defs>
      <path d="M50 5 L71 17 L39 34.5 L57 50.5 L22 69.5 L11 63 L11 28.5 Z" fill={`url(#b${id})`} stroke={`url(#b${id})`} strokeWidth="3" strokeLinejoin="round" />
      <path d="M89 37 L89 71.5 L50 95 L29 83 L61 65.5 L43 49.5 L78 30.5 Z" fill={`url(#o${id})`} stroke={`url(#o${id})`} strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}
