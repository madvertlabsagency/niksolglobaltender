import "server-only";
import { requireContext } from "../auth/session";
import { assertCan, type Permission } from "../rbac";

/** Resolve the signed-in user and enforce a permission in one step (server actions). */
export async function actionContext(perm: Permission) {
  const ctx = await requireContext();
  assertCan(ctx.role, perm, ctx.user.is_platform_admin);
  return { ...ctx, orgId: ctx.org.organization_id, userId: ctx.user.id };
}

export type ActionResult = { ok: true; message?: string; id?: string } | { ok: false; error: string };

export function fail(e: unknown): ActionResult {
  const msg = e instanceof Error ? e.message : String(e);
  if (/permission/i.test(msg)) return { ok: false, error: "You do not have permission to do this." };
  if (/violates row-level security/i.test(msg)) return { ok: false, error: "Not permitted for your organization or role." };
  console.error("[action]", msg);
  return { ok: false, error: "The action failed. Please retry." };
}
