"use client";

import { useEffect, useState } from "react";
import { NiksolMark } from "./niksol-mark";

/** Brief animated brand intro, once per browser session. Skipped for reduced-motion users. */
export function Splash() {
  const [phase, setPhase] = useState<"show" | "leaving" | "done">("done");
  useEffect(() => {
    const seen = sessionStorage.getItem("ni_splash");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (seen || reduce) return;
    sessionStorage.setItem("ni_splash", "1");
    setPhase("show");
  }, []);
  useEffect(() => {
    if (phase === "show") { const a = setTimeout(() => setPhase("leaving"), 1500); return () => clearTimeout(a); }
    if (phase === "leaving") { const b = setTimeout(() => setPhase("done"), 550); return () => clearTimeout(b); }
  }, [phase]);
  if (phase === "done") return null;
  return (
    <div aria-hidden className={`ni-splash fixed inset-0 z-[100] overflow-hidden flex flex-col items-center justify-center bg-navy-950 ${phase === "leaving" ? "ni-splash-out" : ""}`}>
      <div className="ni-splash-glow absolute size-72 rounded-full" />
      <NiksolMark className="ni-splash-mark relative size-24" />
      <p className="ni-splash-text relative mt-6 text-2xl font-extrabold tracking-[0.3em] text-white">NIKSOL</p>
      <p className="ni-splash-text2 relative mt-1 bg-gradient-to-r from-amber-300 to-orange-400 bg-clip-text text-xs font-bold tracking-[0.5em] text-transparent">INTELLIGENCE</p>
    </div>
  );
}
