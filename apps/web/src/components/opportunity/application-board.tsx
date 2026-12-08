"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { DndContext, PointerSensor, KeyboardSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { APPLICATION_STAGES } from "@/lib/applications";
import { setApplicationStage } from "@/lib/actions/applications";
import { Deadline } from "@/components/data/display";
import { cn, formatMoney } from "@/lib/utils";

export type AppCard = { tender_id: string; status: string; title: string; country_code: string | null; deadline_at: string | null; owner: string | null; total_score: number | null; estimated_value: number | null; currency: string | null; comments: number };

function Card({ c, canWrite, now, onMove }: { c: AppCard; canWrite: boolean; now: string; onMove: (id: string, s: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: c.tender_id, disabled: !canWrite });
  return (
    <div ref={setNodeRef} style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined}
      className={cn("rounded-lg border border-border bg-surface p-3 text-xs shadow-[0_2px_8px_-4px_rgba(16,33,49,.25)]", isDragging && "z-50 rotate-1 shadow-xl ring-2 ring-accent")}>
      <div {...listeners} {...attributes} className={cn(canWrite && "cursor-grab active:cursor-grabbing")}>
        <div className="mb-1 flex items-center gap-1.5">
          {c.country_code ? <span className={`fi fi-${c.country_code.trim().toLowerCase()} rounded-[2px]`} aria-hidden /> : null}
          {c.total_score !== null ? <span className="tabular rounded bg-emerald-500/10 px-1 font-bold text-emerald-700 dark:text-emerald-300">{Math.round(c.total_score)}</span> : null}
          {c.comments ? <span className="text-muted">💬 {c.comments}</span> : null}
        </div>
        <Link href={`/tenders/${c.tender_id}`} className="line-clamp-3 font-semibold leading-snug hover:text-accent" onPointerDown={(e) => e.stopPropagation()}>{c.title}</Link>
      </div>
      <div className="mt-2 space-y-0.5 text-muted">
        <Deadline at={c.deadline_at} now={now} />
        {c.estimated_value !== null ? <p className="tabular">{formatMoney(c.estimated_value, c.currency)}</p> : null}
        {c.owner ? <p>Owner: {c.owner}</p> : null}
      </div>
      {canWrite ? (
        <select aria-label={`Move ${c.title}`} value={c.status} onChange={(e) => onMove(c.tender_id, e.target.value)} className="mt-2 h-7 w-full rounded border border-border bg-surface-2 px-1 text-[11px]">
          {APPLICATION_STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      ) : null}
    </div>
  );
}

function Column({ stage, cards, children }: { stage: (typeof APPLICATION_STAGES)[number]; cards: AppCard[]; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.key });
  const head = { won: "from-emerald-500 to-emerald-700", lost: "from-orange-500 to-red-600", submitted: "from-blue-500 to-indigo-600", waiting_result: "from-amber-400 to-orange-500" }[stage.key as string] ?? "from-slate-500 to-slate-700";
  return (
    <section ref={setNodeRef} aria-label={stage.label} className={cn("flex w-64 shrink-0 flex-col rounded-card border border-border bg-surface-2/70", isOver && "ring-2 ring-accent")}>
      <header className={cn("flex items-center justify-between rounded-t-card bg-gradient-to-r px-3 py-2 text-xs font-bold text-white", head)}>
        <span>{stage.label}</span><span className="tabular rounded bg-white/20 px-1.5">{cards.length}</span>
      </header>
      <div className="flex min-h-24 flex-col gap-2 p-2">{children}</div>
    </section>
  );
}

export function ApplicationBoard({ cards, canWrite, now }: { cards: AppCard[]; canWrite: boolean; now: string }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [optimistic, move] = useOptimistic(cards, (state, { id, status }: { id: string; status: string }) => state.map((c) => (c.tender_id === id ? { ...c, status } : c)));
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const onMove = (id: string, status: string) => start(async () => {
    move({ id, status });
    const r = await setApplicationStage(id, status);
    if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error);
  });
  const onDragEnd = (e: DragEndEvent) => {
    const to = e.over?.id as string | undefined;
    const card = optimistic.find((c) => c.tender_id === e.active.id);
    if (to && card && card.status !== to) onMove(card.tender_id, to);
  };
  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div className="scrollbar-thin flex gap-3 overflow-x-auto pb-4">
        {APPLICATION_STAGES.map((s) => {
          const list = optimistic.filter((c) => c.status === s.key);
          return <Column key={s.key} stage={s} cards={list}>{list.map((c) => <Card key={c.tender_id} c={c} canWrite={canWrite} now={now} onMove={onMove} />)}</Column>;
        })}
      </div>
    </DndContext>
  );
}
