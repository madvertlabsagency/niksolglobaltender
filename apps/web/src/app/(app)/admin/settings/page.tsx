import { requireContext } from "@/lib/auth/session";
import { withUser } from "@/lib/db";
import { can } from "@/lib/rbac";
import { getSetting, WHATSAPP_DEFAULT } from "@/lib/settings";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/states";
import { WhatsAppForm } from "@/components/admin/whatsapp-form";

export const metadata = { title: "Application settings" };

export default async function SettingsPage() {
  const ctx = await requireContext();
  const canEdit = can(ctx.role, "settings.manage", ctx.user.is_platform_admin);
  const whatsapp = await withUser(ctx.user.id, (tx) => getSetting(tx, ctx.org.organization_id, "sharing.whatsapp", WHATSAPP_DEFAULT));
  return (
    <div>
      <PageHeader eyebrow="Administration" title="Application settings" description="Organization-wide settings for NIKSOL Intelligence." />
      {!canEdit ? <Notice tone="warning" className="mb-4">Only organization administrators can change these settings.</Notice> : null}
      <Card>
        <CardHeader title="WhatsApp sharing" description="The “Send on WhatsApp” button on each tender opens WhatsApp with this number and message filled in. The message is sent from the user's own WhatsApp; the platform sends nothing itself." />
        <CardBody><WhatsAppForm value={whatsapp} canEdit={canEdit} /></CardBody>
      </Card>
    </div>
  );
}
