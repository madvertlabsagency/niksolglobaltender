/**
 * Creates an organization, its first administrator and an EMPTY company
 * capability profile (every capability field "unknown" until a person confirms it).
 *
 *   pnpm --filter web bootstrap -- --org "NIKSOL Energy" --email admin@example.com --name "Admin" [--platform-admin] [--madvert] [--role org_admin]
 *
 * AUTH_MODE=local: creates the login in the local auth shim. The password comes from
 *   BOOTSTRAP_ADMIN_PASSWORD or is generated and printed once.
 * AUTH_MODE=supabase: creates (or reuses) the user through the Supabase Admin API
 *   using SUPABASE_SERVICE_ROLE_KEY and sends nothing by email.
 */
import postgres from "postgres";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

async function main() {
  const orgName = arg("org") ?? "NIKSOL Energy";
  const email = arg("email");
  const fullName = arg("name") ?? null;
  const role = arg("role") ?? "org_admin";
  if (!email) throw new Error("--email is required");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const mode = process.env.AUTH_MODE ?? "supabase";
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  let password: string | undefined;
  try {
    let userId: string;
    if (mode === "local") {
      const [existing] = await sql`select id from auth.users where lower(email) = lower(${email})`;
      if (existing) userId = existing.id;
      else {
        password = process.env.BOOTSTRAP_ADMIN_PASSWORD || randomBytes(12).toString("base64url");
        const hash = await bcrypt.hash(password, 12);
        const [u] = await sql`insert into auth.users (email, encrypted_password, email_confirmed_at) values (${email}, ${hash}, now()) returning id`;
        userId = u.id;
      }
    } else {
      const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!base || !key) throw new Error("Supabase mode needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
      const [existing] = await sql`select id from auth.users where lower(email) = lower(${email})`;
      if (existing) userId = existing.id;
      else {
        password = process.env.BOOTSTRAP_ADMIN_PASSWORD || randomBytes(12).toString("base64url");
        const r = await fetch(`${base}/auth/v1/admin/users`, {
          method: "POST",
          headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({ email, password, email_confirm: true }),
        });
        if (!r.ok) throw new Error(`Supabase admin create user failed: ${r.status} ${await r.text()}`);
        userId = (await r.json()).id;
      }
    }

    await sql.begin(async (tx) => {
      await tx`insert into public.users (id, email, full_name, is_platform_admin)
               values (${userId}, ${email}, ${fullName}, ${flag("platform-admin")})
               on conflict (id) do update set full_name = coalesce(excluded.full_name, public.users.full_name),
                 is_platform_admin = public.users.is_platform_admin or excluded.is_platform_admin`;
      const slug = orgName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const [org] = await tx`insert into public.organizations (name, slug, org_type) values (${orgName}, ${slug}, ${flag("madvert") ? "platform" : "client"})
                             on conflict (slug) do update set name = public.organizations.name returning id`;
      await tx`insert into public.organization_members (organization_id, user_id, role, status)
               values (${org.id}, ${userId}, ${role}::org_role, 'active')
               on conflict (organization_id, user_id) do update set role = excluded.role, status = 'active'`;
      await tx`update public.users set default_organization_id = coalesce(default_organization_id, ${org.id}) where id = ${userId}`;
      // Empty profile: no capability is assumed. Status columns default to 'unknown'.
      await tx`insert into public.company_profiles (organization_id, legal_name)
               values (${org.id}, null) on conflict (organization_id) do nothing`;
      await tx`insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, details)
               values (${org.id}, ${userId}, 'system', 'bootstrap.organization', 'organization', ${org.id}, ${tx.json({ role })})`;
      console.log(`Organization: ${orgName} (${org.id})`);
    });
    console.log(`User: ${email} (${userId}) role=${role}${flag("platform-admin") ? " +platform admin" : ""}`);
    if (password && !process.env.BOOTSTRAP_ADMIN_PASSWORD) console.log(`Generated password (shown once, change it after first sign-in): ${password}`);
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
