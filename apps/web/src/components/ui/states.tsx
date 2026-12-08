import { AlertTriangle, Inbox, Info, PlugZap } from "lucide-react";
import { cn } from "@/lib/utils";

export function EmptyState({ title, description, action, icon: Icon = Inbox, className }: { title: string; description?: React.ReactNode; action?: React.ReactNode; icon?: React.ComponentType<{ className?: string }>; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <Icon className="mb-3 size-8 text-muted" />
      <p className="text-sm font-semibold">{title}</p>
      {description ? <div className="mt-1 max-w-md text-xs text-muted">{description}</div> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ title = "Something went wrong", description, className }: { title?: string; description?: React.ReactNode; className?: string }) {
  return <EmptyState icon={AlertTriangle} title={title} description={description} className={className} />;
}

export function Unavailable({ title, description, className }: { title: string; description?: React.ReactNode; className?: string }) {
  return <EmptyState icon={PlugZap} title={title} description={description} className={className} />;
}

export function Notice({ tone = "info", children, className }: { tone?: "info" | "warning" | "danger" | "success"; children: React.ReactNode; className?: string }) {
  const styles = {
    info: "border-blue-500/25 bg-blue-500/5 text-fg",
    warning: "border-amber-500/30 bg-amber-500/5 text-fg",
    danger: "border-orange-600/30 bg-orange-600/5 text-fg",
    success: "border-emerald-500/30 bg-emerald-500/5 text-fg",
  }[tone];
  const Icon = tone === "info" || tone === "success" ? Info : AlertTriangle;
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("flex gap-2 rounded-md border px-3 py-2 text-xs leading-5", styles, className)}>
      <Icon className="mt-0.5 size-3.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded bg-surface-2", className)} />;
}
