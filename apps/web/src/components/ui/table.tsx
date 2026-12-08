import { cn } from "@/lib/utils";

export function Table({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className="scrollbar-thin w-full overflow-x-auto">
      <table className={cn("w-full border-collapse text-sm", className)}>{children}</table>
    </div>
  );
}
export function THead({ children }: { children: React.ReactNode }) {
  return <thead className="border-b border-border bg-surface-2 text-left text-[11px] font-semibold uppercase tracking-wide text-muted">{children}</thead>;
}
export function Th({ className, children, ...p }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return <th scope="col" className={cn("px-3 py-2 font-semibold whitespace-nowrap", className)} {...p}>{children}</th>;
}
export function Tr({ className, children }: { className?: string; children: React.ReactNode }) {
  return <tr className={cn("border-b border-border last:border-0 hover:bg-surface-2/60", className)}>{children}</tr>;
}
export function Td({ className, children, ...p }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("px-3 py-2 align-top", className)} {...p}>{children}</td>;
}
