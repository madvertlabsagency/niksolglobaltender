"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { env } from "../env";
import { LOCAL_COOKIE, LOCAL_COOKIE_MAX_AGE, localSignIn } from "./local";
import { supabaseServer } from "./supabase";
import { ORG_COOKIE, getContext } from "./session";
import { rateLimit } from "../rate-limit";
import { audit } from "../audit";

const signInSchema = z.object({ email: z.string().trim().email().max(320), password: z.string().min(1).max(200), next: z.string().optional() });

export type SignInState = { error?: string };

function safeNext(n: string | undefined) {
  return n && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : "/dashboard";
}

export async function signIn(_: SignInState, form: FormData): Promise<SignInState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Enter a valid email address and password." };
  const { email, password, next } = parsed.data;
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (!rateLimit(`login:${ip}`, 20, 15 * 60_000) || !rateLimit(`login:${email.toLowerCase()}`, 8, 15 * 60_000)) {
    return { error: "Too many sign-in attempts. Wait a few minutes and try again." };
  }
  let userId: string | null = null;
  if (env().AUTH_MODE === "local") {
    const r = await localSignIn(email, password);
    if (r) {
      const store = await cookies();
      store.set(LOCAL_COOKIE, r.token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: LOCAL_COOKIE_MAX_AGE });
      userId = r.userId;
    }
  } else {
    const supabase = await supabaseServer();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (!error) userId = data.user?.id ?? null;
  }
  if (!userId) {
    await audit({ actorType: "user", action: "auth.sign_in_failed", details: { email_domain: email.split("@")[1] ?? null } });
    return { error: "Incorrect email or password." };
  }
  await audit({ actorId: userId, action: "auth.sign_in" });
  redirect(safeNext(next));
}

export async function signOut() {
  const ctx = await getContext();
  const store = await cookies();
  if (env().AUTH_MODE === "local") store.delete(LOCAL_COOKIE);
  else await (await supabaseServer()).auth.signOut();
  store.delete(ORG_COOKIE);
  if (ctx) await audit({ actorId: ctx.user.id, action: "auth.sign_out" });
  redirect("/login");
}

export async function switchOrg(form: FormData) {
  const ctx = await getContext();
  const id = String(form.get("org") ?? "");
  if (!ctx || !ctx.memberships.some((m) => m.organization_id === id)) return;
  (await cookies()).set(ORG_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 180 });
  redirect("/dashboard");
}
