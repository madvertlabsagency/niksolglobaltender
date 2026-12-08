"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withSystem } from "../db";
import { audit } from "../audit";
import { ORG_ROLES } from "../rbac";
import { actionContext, fail, type ActionResult } from "./context";

const NewMember = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  fullName: z.string().trim().min(2, "Enter the person's name").max(120),
  role: z.enum(ORG_ROLES),
});

function tempPassword() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(randomBytes(14), (b) => abc[b % abc.length]).join("");
}

/** Adds a teammate: records the invitation, then creates their login with a one-time password
 *  that the administrator passes on. The sign-up trigger turns the invitation into a membership. */
export async function addMember(input: { email: string; fullName: string; role: string }): Promise<ActionResult & { password?: string }> {
  try {
    const ctx = await actionContext("members.manage");
    const p = NewMember.safeParse(input);
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid input" };
    const { email, fullName, role } = p.data;
    const password = tempPassword();
    const result = await withSystem(async (tx) => {
      const [existing] = await tx`select id from auth.users where lower(email) = ${email}`;
      if (existing) {
        await tx`insert into public.organization_members (organization_id, user_id, role, status, invited_by)
                 values (${ctx.orgId}, ${existing.id}, ${role}, 'active', ${ctx.userId})
                 on conflict (organization_id, user_id) do update set role = excluded.role, status = 'active'`;
        return "existing";
      }
      await tx`insert into public.organization_invitations (organization_id, email, role, full_name, invited_by)
               values (${ctx.orgId}, ${email}, ${role}, ${fullName}, ${ctx.userId})`;
      const [u] = await tx`
        insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
          confirmation_token, recovery_token, email_change_token_new, email_change)
        values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', ${email},
          extensions.crypt(${password}, extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}'::jsonb, ${{ full_name: fullName } as never}::jsonb, now(), now(), '', '', '', '')
        returning id`;
      await tx`insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
               values (gen_random_uuid(), ${u.id}, ${u.id}::text,
                 jsonb_build_object('sub', ${u.id}::text, 'email', ${email}::text, 'email_verified', true), 'email', now(), now(), now())`;
      return "created";
    });
    await audit({ orgId: ctx.orgId, actorId: ctx.userId, action: "member.added", entityType: "user", details: { email, role } });
    revalidatePath("/admin/users");
    return result === "existing"
      ? { ok: true, message: `${email} already had a login and now has access to this organization` }
      : { ok: true, message: `Login created for ${email}`, password };
  } catch (e) {
    return fail(e);
  }
}
