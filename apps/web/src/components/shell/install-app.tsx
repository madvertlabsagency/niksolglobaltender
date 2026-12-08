"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

function standalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/**
 * "Install app" for the home screen. Chrome, Edge and Android offer a native prompt;
 * iPhone Safari has none, so it shows the Share → Add to Home Screen steps instead.
 */
export function InstallApp({ variant = "button" }: { variant?: "button" | "menu" }) {
  const [prompt, setPrompt] = useState<PromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(true);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    setInstalled(standalone());
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent));
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as PromptEvent); };
    const onInstalled = () => { setInstalled(true); setPrompt(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  if (installed) return null;
  const click = async () => {
    if (prompt) {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      if (outcome === "accepted") setInstalled(true);
      setPrompt(null);
    } else setHelp(true);
  };
  return (
    <>
      {variant === "menu" ? (
        <button type="button" onClick={click} className="flex w-full items-center gap-2 rounded-lg bg-gradient-to-r from-emerald-500 to-emerald-700 px-3 py-2 text-[13px] font-semibold text-white shadow-[0_6px_16px_-6px_rgba(16,185,129,0.7)]">
          <Download className="size-4" /> Install NIKSOL app
        </button>
      ) : (
        <button type="button" onClick={click} title="Install the NIKSOL app on this device"
          className="flex items-center gap-1.5 rounded-md bg-gradient-to-b from-emerald-500 to-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white shadow-[0_4px_12px_-4px_rgba(16,185,129,0.7)]">
          <Download className="size-3.5" /> <span className="hidden sm:inline">Install app</span><span className="sm:hidden">Install</span>
        </button>
      )}
      {help ? (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 p-4 sm:items-center" onClick={() => setHelp(false)}>
          <div role="dialog" aria-modal aria-label="Install the NIKSOL app" className="w-full max-w-sm rounded-2xl bg-surface p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/icons/icon-192.png" alt="" className="size-11 rounded-xl" />
                <div><p className="font-bold">Install NIKSOL Intelligence</p><p className="text-xs text-muted">Opens full screen, like a native app</p></div>
              </div>
              <button onClick={() => setHelp(false)} aria-label="Close" className="rounded p-1 text-muted"><X className="size-4" /></button>
            </div>
            {ios ? (
              <ol className="mt-4 space-y-2 text-sm">
                <li>1. Tap the <Share className="inline size-4 align-text-bottom text-blue-500" /> <strong>Share</strong> button in Safari&apos;s toolbar.</li>
                <li>2. Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>3. Tap <strong>Add</strong>. The NIKSOL icon appears on your home screen.</li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2 text-sm">
                <li>1. Open the browser menu (<strong>⋮</strong> in Chrome or Edge).</li>
                <li>2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>3. Confirm. The NIKSOL icon appears with your apps.</li>
              </ol>
            )}
            <p className="mt-4 text-xs text-muted">The app needs an internet connection; tender data is not stored on the device.</p>
          </div>
        </div>
      ) : null}
    </>
  );
}
