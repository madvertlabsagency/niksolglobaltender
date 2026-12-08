import "server-only";
import postgres from "postgres";
import { env } from "./env";

type Sql = postgres.Sql<Record<string, unknown>>;
export type Tx = postgres.TransactionSql<Record<string, unknown>>;

const globalForDb = globalThis as unknown as { __niksolSql?: Sql };

export function sql(): Sql {
  if (!globalForDb.__niksolSql) {
    globalForDb.__niksolSql = postgres(env().DATABASE_URL, {
      max: Number(process.env.DB_POOL_MAX ?? 5),
      prepare: false, // required for Supabase transaction pooler
      idle_timeout: 20,
      connect_timeout: 15,
      types: { numeric: { to: 1700, from: [1700], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x) } },
      connection: { search_path: "public, extensions" },
    }) as unknown as Sql;
  }
  return globalForDb.__niksolSql;
}

/**
 * Run queries as the signed-in user with row-level security enforced:
 * the transaction switches to the `authenticated` role and sets the JWT
 * claims that auth.uid() reads — exactly what Supabase/PostgREST does.
 */
export async function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error("invalid user id");
  return sql().begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)`;
    await tx.unsafe("set local role authenticated");
    return fn(tx);
  }) as Promise<T>;
}

/**
 * Privileged access (bypasses RLS). Only for server-side system tasks after
 * the caller has been authorised in code: bootstrap, internal pipeline,
 * notification fan-out, audit writes.
 */
export async function withSystem<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return sql().begin(async (tx) => fn(tx)) as Promise<T>;
}
