import "server-only";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { env } from "../env";
import { withSystem } from "../db";

export const LOCAL_COOKIE = "ni_session";
const MAX_AGE = 60 * 60 * 12;
let DUMMY_HASH: string | undefined;

function key() {
  return new TextEncoder().encode(env().LOCAL_AUTH_SECRET!);
}

export async function localSignIn(email: string, password: string): Promise<{ token: string; userId: string } | null> {
  const rows = await withSystem((tx) => tx`
    select id, encrypted_password, banned_until from auth.users where lower(email) = lower(${email}) limit 1`);
  const u = rows[0] as { id: string; encrypted_password: string | null; banned_until: Date | null } | undefined;
  // constant-ish time: always run a bcrypt comparison
  const hash = u?.encrypted_password ?? (DUMMY_HASH ??= bcrypt.hashSync("not-a-real-password", 10));
  const ok = await bcrypt.compare(password, hash);
  if (!u || !ok || (u.banned_until && u.banned_until > new Date())) return null;
  const token = await new SignJWT({ role: "authenticated" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(u.id)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .setIssuer("niksol-local")
    .sign(key());
  return { token, userId: u.id };
}

export async function verifyLocalToken(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { issuer: "niksol-local", algorithms: ["HS256"] });
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

export const LOCAL_COOKIE_MAX_AGE = MAX_AGE;

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 12);
}
