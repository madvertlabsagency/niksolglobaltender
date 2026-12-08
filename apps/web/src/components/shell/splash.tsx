"use client";

import { useEffect, useRef, useState } from "react";

type Phase = "video" | "bismillah" | "leaving" | "done";

/**
 * Brand intro, once per browser session: the NIKSOL Energy logo animation, then
 * Bismillah ir-Rahman ir-Rahim, then the portal fades in. Tap anywhere to skip.
 * Reduced-motion users go straight to the Bismillah card.
 */
export function Splash() {
  const [phase, setPhase] = useState<Phase>("done");
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (sessionStorage.getItem("ni_intro")) return;
    sessionStorage.setItem("ni_intro", "1");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPhase(reduce ? "bismillah" : "video");
  }, []);

  useEffect(() => {
    if (phase === "video") {
      const v = video.current;
      v?.play().catch(() => setPhase("bismillah"));            // autoplay blocked → skip to Bismillah
      const guard = setTimeout(() => setPhase("bismillah"), 7000); // never hang on a slow network
      return () => clearTimeout(guard);
    }
    if (phase === "bismillah") { const t = setTimeout(() => setPhase("leaving"), 2600); return () => clearTimeout(t); }
    if (phase === "leaving") { const t = setTimeout(() => setPhase("done"), 650); return () => clearTimeout(t); }
  }, [phase]);

  if (phase === "done") return null;
  const skip = () => setPhase(phase === "video" ? "bismillah" : "leaving");
  return (
    <div role="presentation" onClick={skip}
      className={`fixed inset-0 z-[100] flex cursor-pointer items-center justify-center overflow-hidden bg-[#efeeec] ${phase === "leaving" ? "ni-splash-out" : ""}`}>
      {phase === "video" ? (
        <video ref={video} src="/brand/niksol-intro.mp4" poster="/brand/niksol-intro-poster.jpg" muted playsInline preload="auto"
          onEnded={() => setPhase("bismillah")} className="h-full w-full object-contain sm:object-cover" />
      ) : (
        <div className="ni-bismillah relative flex flex-col items-center px-6 text-center">
          <div className="absolute -inset-40 bg-[radial-gradient(closest-side,rgba(52,120,246,.14),rgba(255,176,32,.06)_55%,transparent)]" />
          <p dir="rtl" lang="ar" className="relative bg-gradient-to-b from-[#3478f6] to-[#1a4cc0] bg-clip-text drop-shadow-[0_6px_18px_rgba(31,95,224,.25)] font-['Amiri',serif] text-5xl font-bold leading-[1.6] text-transparent sm:text-7xl">
            بِسْمِ ٱللَّٰهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ
          </p>
          <p className="relative mt-3 text-xs font-semibold uppercase tracking-[0.35em] text-slate-500">In the name of Allah, the Most Gracious, the Most Merciful</p>
        </div>
      )}
      <button type="button" onClick={(e) => { e.stopPropagation(); setPhase("leaving"); }}
        className="absolute bottom-5 right-5 rounded-full bg-white/70 px-3 py-1 text-xs font-semibold text-slate-600 shadow backdrop-blur hover:bg-white">Skip</button>
    </div>
  );
}
