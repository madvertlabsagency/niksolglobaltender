import { requireContext } from "@/lib/auth/session";
import { withUser } from "@/lib/db";
import { can } from "@/lib/rbac";
import { Card, CardHeader } from "@/components/ui/card";
import { CommentThread, type CommentRow } from "./comment-thread";

/** Team discussion on any record, with @mentions (server loader). */
export async function NotesPanel({ relatedType, relatedId }: { relatedType: string; relatedId: string }) {
  const ctx = await requireContext();
  const { rows, members } = await withUser(ctx.user.id, async (tx) => ({
    rows: await tx`select n.id, n.body, n.parent_id, n.created_at, n.created_by, coalesce(u.full_name, u.email) as author
      from public.notes n left join public.users u on u.id = n.created_by
      where n.organization_id = ${ctx.org.organization_id} and n.related_type = ${relatedType} and n.related_id = ${relatedId} order by n.created_at`,
    members: await tx`select u.id, coalesce(u.full_name, u.email) as name from public.organization_members m join public.users u on u.id = m.user_id
      where m.organization_id = ${ctx.org.organization_id} and m.status = 'active' order by 2`,
  }));
  return (
    <Card>
      <CardHeader title={`Team comments (${rows.length})`} description="Visible to your organization. Type @ to mention a teammate — they get notified." />
      <CommentThread
        relatedType={relatedType} relatedId={relatedId} rows={rows as unknown as CommentRow[]} members={members as unknown as { id: string; name: string }[]}
        currentUserId={ctx.user.id} canWrite={can(ctx.role, "write", ctx.user.is_platform_admin)} now={new Date().toISOString()}
      />
    </Card>
  );
}
