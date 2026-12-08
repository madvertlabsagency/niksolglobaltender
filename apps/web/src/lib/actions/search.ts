"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "../db";
import { actionContext, fail, type ActionResult } from "./context";

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  scope: z.enum(["tenders", "awards", "contractors"]),
  query: z.record(z.string(), z.string().max(600)),
  alert: z.enum(["none", "immediate", "hourly", "daily", "weekly"]),
});

export async function saveSearch(input: z.infer<typeof schema>): Promise<ActionResult> {
  try {
    const ctx = await actionContext("read");
    const d = schema.parse(input);
    const { page: _p, ...query } = d.query;
    const [r] = await withUser(ctx.userId, (tx) => tx`
      insert into public.saved_searches (organization_id, user_id, name, scope, query, alert_frequency)
      values (${ctx.orgId}, ${ctx.userId}, ${d.name}, ${d.scope}, ${tx.json(query)}, ${d.alert}) returning id`);
    revalidatePath("/opportunities/saved");
    return { ok: true, message: "Search saved", id: r.id };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteSavedSearch(id: string): Promise<ActionResult> {
  try {
    const ctx = await actionContext("read");
    await withUser(ctx.userId, (tx) => tx`delete from public.saved_searches where id = ${z.string().uuid().parse(id)} and user_id = ${ctx.userId}`);
    revalidatePath("/opportunities/saved");
    return { ok: true, message: "Deleted" };
  } catch (e) {
    return fail(e);
  }
}
