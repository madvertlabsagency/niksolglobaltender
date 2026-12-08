/**
 * Boolean search parser.
 *   solar AND (EPC OR inverter) -street "mini grid" transform*
 * Grammar: or := and (OR and)* ; and := unary ((AND)? unary)* ; unary := (NOT|-) unary | primary
 *          primary := "(" or ")" | "phrase" | word[*]
 * Implicit adjacency means AND. Unbalanced input degrades gracefully, never throws.
 */
export type Node =
  | { type: "term"; value: string; prefix: boolean }
  | { type: "phrase"; value: string }
  | { type: "and" | "or"; left: Node; right: Node }
  | { type: "not"; node: Node };

type Tok = { t: "word" | "phrase" | "and" | "or" | "not" | "lp" | "rp"; v?: string };

const MAX_TERMS = 24;

function tokenize(input: string): Tok[] {
  const toks: Tok[] = [];
  const s = input.normalize("NFKC").slice(0, 500);
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "(") { toks.push({ t: "lp" }); i++; continue; }
    if (c === ")") { toks.push({ t: "rp" }); i++; continue; }
    if (c === '"' || c === "“" || c === "”") {
      const end = s.slice(i + 1).search(/["”“]/);
      const body = end === -1 ? s.slice(i + 1) : s.slice(i + 1, i + 1 + end);
      if (body.trim()) toks.push({ t: "phrase", v: body.trim() });
      i = end === -1 ? s.length : i + end + 2;
      continue;
    }
    if (c === "-" && (i === 0 || /[\s(]/.test(s[i - 1]))) { toks.push({ t: "not" }); i++; continue; }
    const m = s.slice(i).match(/^[^\s()"“”]+/);
    if (!m) { i++; continue; }
    const w = m[0];
    i += w.length;
    if (w === "AND" || w === "&&" || w === "&") toks.push({ t: "and" });
    else if (w === "OR" || w === "||" || w === "|") toks.push({ t: "or" });
    else if (w === "NOT" || w === "!") toks.push({ t: "not" });
    else toks.push({ t: "word", v: w });
  }
  return toks;
}

function cleanWord(w: string): { value: string; prefix: boolean } | null {
  const prefix = w.endsWith("*");
  const value = w.replace(/\*+$/, "").replace(/[^\p{L}\p{N}\-_.\/]/gu, "").replace(/^[-.\/]+|[-.\/]+$/g, "").toLowerCase();
  return value ? { value, prefix } : null;
}

export function parseBoolean(input: string): Node | null {
  const toks = tokenize(input);
  let p = 0;
  let terms = 0;
  const peek = () => toks[p];
  function primary(): Node | null {
    const tk = toks[p];
    if (!tk) return null;
    if (tk.t === "lp") {
      p++;
      const n = orExpr();
      if (peek()?.t === "rp") p++;
      return n;
    }
    if (tk.t === "phrase") { p++; terms++; const v = tk.v!.replace(/[^\p{L}\p{N}\s\-]/gu, " ").replace(/\s+/g, " ").trim().toLowerCase(); return v ? { type: "phrase", value: v } : null; }
    if (tk.t === "word") { p++; terms++; const c = cleanWord(tk.v!); return c ? { type: "term", ...c } : null; }
    p++; // stray operator / paren
    return null;
  }
  function unary(): Node | null {
    if (peek()?.t === "not") {
      p++;
      const n = unary();
      return n ? { type: "not", node: n } : null;
    }
    return primary();
  }
  function andExpr(): Node | null {
    let left = unary();
    while (p < toks.length && terms < MAX_TERMS) {
      const tk = peek();
      if (tk.t === "or" || tk.t === "rp") break;
      if (tk.t === "and") p++;
      const right = unary();
      if (!right) continue;
      left = left ? { type: "and", left, right } : right;
    }
    return left;
  }
  function orExpr(): Node | null {
    let left = andExpr();
    while (peek()?.t === "or") {
      p++;
      const right = andExpr();
      if (!right) continue;
      left = left ? { type: "or", left, right } : right;
    }
    return left;
  }
  let root: Node | null = null;
  while (p < toks.length && terms < MAX_TERMS) {
    const before = p;
    const n = orExpr();
    if (n) root = root ? { type: "and", left: root, right: n } : n;
    if (p === before) p++;
  }
  // A query that is only negations cannot be ranked; Postgres handles it, but keep it explicit.
  return root;
}

export function describe(n: Node | null): string {
  if (!n) return "";
  switch (n.type) {
    case "term": return n.value + (n.prefix ? "*" : "");
    case "phrase": return `"${n.value}"`;
    case "not": return `NOT ${describe(n.node)}`;
    case "and": return `(${describe(n.left)} AND ${describe(n.right)})`;
    case "or": return `(${describe(n.left)} OR ${describe(n.right)})`;
  }
}

/** Collect positive terms for highlighting / natural-language ranking. */
export function positiveTerms(n: Node | null, negated = false, out: string[] = []): string[] {
  if (!n) return out;
  if (n.type === "term" || n.type === "phrase") { if (!negated) out.push(n.value); }
  else if (n.type === "not") positiveTerms(n.node, !negated, out);
  else { positiveTerms(n.left, negated, out); positiveTerms(n.right, negated, out); }
  return out;
}
