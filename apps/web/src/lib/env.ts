import "server-only";
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  AUTH_MODE: z.enum(["supabase", "local"]).default("supabase"),
  LOCAL_AUTH_SECRET: z.string().min(32).optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  STORAGE_DRIVER: z.enum(["local", "supabase"]).default("local"),
  LOCAL_STORAGE_DIR: z.string().default(".data/storage"),
  INTERNAL_API_SECRET: z.string().min(24).optional(),
  APP_BASE_URL: z.string().url().optional(),
  AI_PROVIDER: z.enum(["none", "openai", "anthropic", "gemini"]).default("none"),
  AI_MODEL_FAST: z.string().optional(),
  AI_MODEL_STRONG: z.string().optional(),
  EMBEDDING_PROVIDER: z.enum(["none", "openai", "gemini"]).default("none"),
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  GITHUB_DISPATCH_TOKEN: z.string().optional(),
  GITHUB_REPOSITORY: z.string().optional(),
  VERCEL_ENV: z.string().optional(),
});

export type Env = z.infer<typeof schema>;
let cached: Env | null = null;

/**
 * Accept the names set by the Supabase integration for Vercel, so connecting
 * Supabase in Vercel is enough. Explicit names always win.
 */
function source(): Record<string, string | undefined> {
  const p = process.env;
  const pick = (...names: string[]) => names.map((n) => p[n]).find((v) => v && v.trim()) || undefined;
  return {
    ...p,
    DATABASE_URL: cleanDbUrl(pick("DATABASE_URL", "POSTGRES_URL")),
    NEXT_PUBLIC_SUPABASE_URL: pick("NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: pick("NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_PUBLISHABLE_KEY"),
    SUPABASE_SERVICE_ROLE_KEY: pick("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY"),
    APP_BASE_URL: pick("APP_BASE_URL") ?? (p.VERCEL_PROJECT_PRODUCTION_URL ? `https://${p.VERCEL_PROJECT_PRODUCTION_URL}` : undefined),
  };
}

/** Keep only parameters Postgres understands (the integration adds e.g. `supa=base-pooler.x`). */
function cleanDbUrl(url: string | undefined) {
  if (!url) return url;
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (!["sslmode", "options", "application_name"].includes(k)) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return url;
  }
}

/** Problems with the server configuration, by variable name. Never includes values. */
export function configProblems(): string[] {
  const parsed = schema.safeParse(source());
  if (!parsed.success) return parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  const e = parsed.data;
  const out: string[] = [];
  if (e.AUTH_MODE === "local") {
    if (!e.LOCAL_AUTH_SECRET) out.push("LOCAL_AUTH_SECRET: required when AUTH_MODE=local (32+ characters)");
    if (e.VERCEL_ENV === "production") out.push("AUTH_MODE: local sign-in is not permitted in production; use supabase");
  }
  if (e.AUTH_MODE === "supabase" && (!e.NEXT_PUBLIC_SUPABASE_URL || !e.NEXT_PUBLIC_SUPABASE_ANON_KEY)) {
    out.push("NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY: required when AUTH_MODE=supabase");
  }
  return out;
}

export function env(): Env {
  if (cached) return cached;
  const problems = configProblems();
  if (problems.length) throw new Error("Invalid environment configuration: " + problems.join("; "));
  cached = schema.parse(source());
  return cached;
}
