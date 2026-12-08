import { NiksolMark } from "./niksol-mark";

/** Shown instead of the app when the deployment is missing required server settings. */
export function SetupRequired({ problems }: { problems: string[] }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-6 text-white">
      <div className="w-full max-w-xl rounded-2xl border border-white/10 bg-white/5 p-8 shadow-2xl">
        <div className="flex items-center gap-3">
          <NiksolMark className="h-10 w-10" />
          <div>
            <div className="text-lg font-bold">NIKSOL Intelligence needs setting up</div>
            <div className="text-sm text-white/60">This deployment is missing server configuration.</div>
          </div>
        </div>
        <p className="mt-6 text-sm text-white/80">An administrator must add these environment variables in the hosting project settings, then redeploy:</p>
        <ul className="mt-3 space-y-1 font-mono text-xs text-amber-300">
          {problems.map((p) => <li key={p}>• {p}</li>)}
        </ul>
        <p className="mt-6 text-xs text-white/50">See docs/deployment.md in the repository. No values are shown here.</p>
      </div>
    </div>
  );
}
