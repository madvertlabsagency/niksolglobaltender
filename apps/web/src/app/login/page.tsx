import { redirect } from "next/navigation";
import { getSessionUserId } from "@/lib/auth/session";
import { Wordmark } from "@/components/shell/wordmark";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getSessionUserId()) redirect("/dashboard");
  const { next } = await searchParams;
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="ni-gloss-dark relative hidden flex-col justify-between p-10 text-slate-300 lg:flex">
        <Wordmark />
        <div className="max-w-md">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-400">Global Tender &amp; Contract Acquisition System</p>
          <h1 className="mt-3 text-3xl font-bold leading-tight text-white">Discover opportunities. Identify winners. Build partnerships. Win contracts.</h1>
          <p className="mt-4 text-sm leading-6 text-slate-400">
            Procurement notices and contract awards from official public sources, matched against NIKSOL&apos;s verified capabilities —
            with every figure traceable to its source.
          </p>
        </div>
        <p className="text-xs text-slate-500">Engineered by MADVERT LABS for NIKSOL Energy</p>
      </section>
      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden"><span className="inline-block rounded-lg bg-navy-900 p-3"><Wordmark /></span></div>
          <h2 className="text-xl font-bold">Sign in</h2>
          <p className="mb-6 mt-1 text-sm text-muted">Access is by invitation from your organization administrator.</p>
          <LoginForm next={next} />
        </div>
      </section>
    </div>
  );
}
