"use client";

import { useRouter, usePathname } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { CornerDownRight, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addComment, deleteComment } from "@/lib/actions/comments";
import { relativeTime } from "@/lib/utils";

export type CommentRow = { id: string; body: string; parent_id: string | null; created_at: string; created_by: string | null; author: string | null };
type Member = { id: string; name: string };

function Body({ text }: { text: string }) {
  const parts = text.split(/(@\[[^\]]{1,80}\]\([0-9a-f-]{36}\))/gi);
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-6">
      {parts.map((p, i) => {
        const m = p.match(/^@\[([^\]]+)\]\(([0-9a-f-]{36})\)$/i);
        return m ? <span key={i} className="rounded bg-emerald-500/10 px-1 font-semibold text-emerald-700 dark:text-emerald-300">@{m[1]}</span> : <span key={i}>{p}</span>;
      })}
    </p>
  );
}

function Avatar({ name }: { name: string | null }) {
  const initials = (name ?? "?").split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");
  return <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-[11px] font-bold text-white shadow">{initials}</span>;
}

function Composer({ members, onSubmit, pending, placeholder, autoFocus }: { members: Member[]; onSubmit: (body: string) => void; pending: boolean; placeholder: string; autoFocus?: boolean }) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  // the textarea shows "@Name"; we keep a map to the encoded form on submit
  const [picked, setPicked] = useState<Member[]>([]);
  const options = useMemo(() => (query === null ? [] : members.filter((m) => m.name.toLowerCase().includes(query.toLowerCase())).slice(0, 6)), [query, members]);

  const onChange = (v: string) => {
    setText(v);
    const caret = ref.current?.selectionStart ?? v.length;
    const m = v.slice(0, caret).match(/(?:^|\s)@([\p{L}\p{N}._-]{0,30})$/u);
    setQuery(m ? m[1] : null);
    setActive(0);
  };
  const pick = (m: Member) => {
    const caret = ref.current?.selectionStart ?? text.length;
    const before = text.slice(0, caret).replace(/@([\p{L}\p{N}._-]{0,30})$/u, `@${m.name} `);
    setText(before + text.slice(caret));
    setPicked((p) => (p.some((x) => x.id === m.id) ? p : [...p, m]));
    setQuery(null);
    requestAnimationFrame(() => ref.current?.focus());
  };
  const submit = () => {
    if (!text.trim()) return;
    let encoded = text;
    for (const m of [...picked].sort((a, b) => b.name.length - a.name.length)) encoded = encoded.split(`@${m.name}`).join(`@[${m.name}](${m.id})`);
    onSubmit(encoded);
    setText("");
    setPicked([]);
  };
  return (
    <div className="relative">
      <textarea
        ref={ref} value={text} autoFocus={autoFocus} rows={2} maxLength={5000} placeholder={placeholder} aria-label="Comment"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (options.length) {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % options.length); return; }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + options.length) % options.length); return; }
            if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(options[active]); return; }
            if (e.key === "Escape") { setQuery(null); return; }
          }
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); }
        }}
        className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
      />
      {options.length ? (
        <ul className="absolute bottom-full z-30 mb-1 w-64 overflow-hidden rounded-card border border-border bg-surface shadow-xl" role="listbox">
          {options.map((m, i) => (
            <li key={m.id} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); pick(m); }} className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${i === active ? "bg-surface-2" : ""}`}>
                <Avatar name={m.name} /> {m.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-1.5 flex items-center justify-between">
        <span className="text-[11px] text-muted">@ to mention · Ctrl/⌘ + Enter to send</span>
        <Button size="sm" onClick={submit} disabled={pending || !text.trim()}><Send /> Post</Button>
      </div>
    </div>
  );
}

export function CommentThread({ relatedType, relatedId, rows, members, currentUserId, canWrite, now }: {
  relatedType: string; relatedId: string; rows: CommentRow[]; members: Member[]; currentUserId: string; canWrite: boolean; now: string;
}) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const roots = rows.filter((r) => !r.parent_id);
  const replies = (id: string) => rows.filter((r) => r.parent_id === id);
  const post = (body: string, parentId: string | null) => start(async () => {
    const r = await addComment({ relatedType, relatedId, body, parentId });
    if (r.ok) { setReplyTo(null); router.refresh(); } else toast.error(r.error);
  });
  const remove = (id: string) => start(async () => { const r = await deleteComment(id, path); if (r.ok) router.refresh(); else toast.error(r.error); });
  const Item = ({ c, nested }: { c: CommentRow; nested?: boolean }) => (
    <li className={`flex gap-2.5 ${nested ? "mt-3" : ""}`}>
      <Avatar name={c.author} />
      <div className="min-w-0 flex-1">
        <p className="text-xs"><span className="font-bold">{c.author ?? "Former member"}</span> <span className="text-muted" title={c.created_at}>{relativeTime(c.created_at, new Date(now))}</span></p>
        <Body text={c.body} />
        <div className="mt-0.5 flex gap-3 text-[11px] text-muted">
          {canWrite && !nested ? <button className="hover:text-fg" onClick={() => setReplyTo(replyTo === c.id ? null : c.id)}><CornerDownRight className="mr-0.5 inline size-3" />Reply</button> : null}
          {c.created_by === currentUserId ? <button className="hover:text-orange-600" onClick={() => remove(c.id)}><Trash2 className="mr-0.5 inline size-3" />Delete</button> : null}
        </div>
        {replies(c.id).length ? <ul className="border-l border-border pl-3">{replies(c.id).map((r) => <Item key={r.id} c={r} nested />)}</ul> : null}
        {replyTo === c.id ? <div className="mt-2"><Composer members={members} pending={pending} onSubmit={(b) => post(b, c.id)} placeholder={`Reply to ${c.author ?? ""}…`} autoFocus /></div> : null}
      </div>
    </li>
  );
  return (
    <div className="space-y-4 p-4">
      {roots.length ? <ul className="space-y-4">{roots.map((c) => <Item key={c.id} c={c} />)}</ul> : <p className="text-sm text-muted">No comments yet. Start the discussion for your team.</p>}
      {canWrite ? <Composer members={members} pending={pending} onSubmit={(b) => post(b, null)} placeholder="Add a comment… e.g. @Ali can you check the bid security?" /> : null}
    </div>
  );
}
