import { redirect } from "next/navigation";
import { getContext } from "@/lib/auth/session";
import { signOut } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";

export default async function NoOrganization() {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  if (ctx.org) redirect("/dashboard");
  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className="max-w-md text-center">
        <h1 className="text-lg font-bold">No active organization</h1>
        <p className="mt-2 text-sm text-muted">
          You are signed in as {ctx.user.email}, but you are not an active member of any organization.
          Ask an administrator to invite you.
        </p>
        <form action={signOut} className="mt-6"><Button variant="secondary">Sign out</Button></form>
      </div>
    </div>
  );
}
