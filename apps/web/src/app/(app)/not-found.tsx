import Link from "next/link";
import { EmptyState } from "@/components/ui/states";

export default function NotFound() {
  return <EmptyState title="Record not found" description="It may have been removed, merged as a duplicate, or belong to another organization." action={<Link className="text-sm text-accent hover:underline" href="/dashboard">Back to Command Center</Link>} />;
}
