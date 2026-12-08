import "server-only";
import { PDFDocument, PDFName, PDFString, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import { NIKSOL_LOGO_PNG_BASE64 } from "./logo";

/** Standard PDF fonts are WinAnsi only; fold everything else to a safe approximation. */
export function pdfSafe(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...").replace(/ /g, " ")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^\x09\x0a\x0d\x20-\x7e¡-ÿ]/g, "?");
}

/** A row value may carry a link: [label, text, url]. */
export type Row = [string, string] | [string, string, string | null | undefined];
type Section = { heading: string; rows?: Row[]; paragraphs?: string[]; quotes?: { label: string; text: string; source: string }[] };

const NAVY = rgb(0.024, 0.071, 0.208), BLUE = rgb(0.122, 0.373, 0.878), BLUE_LIGHT = rgb(0.933, 0.961, 1),
  GOLD = rgb(0.85, 0.6, 0.07), MUTED = rgb(0.36, 0.42, 0.53), LINE = rgb(0.867, 0.902, 0.961), INK = rgb(0.051, 0.106, 0.239);

export async function buildBrief(opts: {
  title: string; subtitle: string; badge: string; sections: Section[]; footer: string;
  sourceUrl?: string | null; sourceName?: string | null; platformUrl?: string | null;
}) {
  const doc = await PDFDocument.create();
  doc.setTitle(pdfSafe(opts.title).slice(0, 200));
  doc.setAuthor("NIKSOL Energy");
  doc.setProducer("NIKSOL Intelligence");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo: PDFImage = await doc.embedPng(Buffer.from(NIKSOL_LOGO_PNG_BASE64, "base64"));
  const W = 595, H = 842, M = 44;
  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;

  const link = (p: PDFPage, x: number, yy: number, w: number, h: number, url: string) => {
    const annot = doc.context.obj({
      Type: "Annot", Subtype: "Link", Rect: [x, yy, x + w, yy + h], Border: [0, 0, 0],
      A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
    });
    const ref = doc.context.register(annot);
    const existing = p.node.lookup(PDFName.of("Annots"));
    if (existing) (existing as unknown as { push: (r: unknown) => void }).push(ref);
    else p.node.set(PDFName.of("Annots"), doc.context.obj([ref]));
  };

  /** Glossy header band: stepped navy → royal blue gradient with a soft highlight. */
  const header = (p: PDFPage, first: boolean) => {
    const bandH = first ? 118 : 54;
    const steps = 40;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      p.drawRectangle({ x: (W / steps) * i, y: H - bandH, width: W / steps + 1, height: bandH,
        color: rgb(0.024 + (0.122 - 0.024) * t, 0.071 + (0.373 - 0.071) * t, 0.208 + (0.878 - 0.208) * t) });
    }
    p.drawRectangle({ x: 0, y: H - bandH * 0.45, width: W, height: bandH * 0.45, color: rgb(1, 1, 1), opacity: 0.06 });
    p.drawRectangle({ x: 0, y: H - bandH - 3, width: W, height: 3, color: GOLD });
    if (first) {
      p.drawRectangle({ x: M - 6, y: H - 104, width: 112, height: 88, color: rgb(1, 1, 1), opacity: 0.96 });
      const s = logo.scaleToFit(100, 76);
      p.drawImage(logo, { x: M + (100 - s.width) / 2, y: H - 98 + (76 - s.height) / 2, width: s.width, height: s.height });
      p.drawText("TENDER INTELLIGENCE BRIEF", { x: M + 124, y: H - 48, size: 9, font: bold, color: rgb(1, 0.78, 0.3) });
      p.drawText("NIKSOL Energy", { x: M + 124, y: H - 70, size: 20, font: bold, color: rgb(1, 1, 1) });
      p.drawText("Solar EPC  -  Pakistan  -  Prepared from official procurement sources", { x: M + 124, y: H - 86, size: 8, font, color: rgb(0.8, 0.86, 1) });
      const gen = `Generated ${new Date().toISOString().slice(0, 10)}`;
      p.drawText(gen, { x: W - M - font.widthOfTextAtSize(gen, 7.5), y: H - 24, size: 7.5, font, color: rgb(0.8, 0.86, 1) });
    } else {
      const s = logo.scaleToFit(40, 32);
      p.drawRectangle({ x: M - 4, y: H - 47, width: s.width + 8, height: 40, color: rgb(1, 1, 1), opacity: 0.96 });
      p.drawImage(logo, { x: M, y: H - 43, width: s.width, height: s.height });
      p.drawText("NIKSOL Energy  -  Tender Intelligence Brief", { x: M + s.width + 16, y: H - 32, size: 9, font: bold, color: rgb(1, 1, 1) });
    }
    return H - bandH - 26;
  };
  const newPage = () => { page = doc.addPage([W, H]); pages.push(page); y = header(page, pages.length === 1); };
  newPage();

  const wrap = (text: string, f: PDFFont, size: number, width: number) => {
    const out: string[] = [];
    for (const para of pdfSafe(text).split(/\n/)) {
      let line = "";
      for (let word of para.split(/\s+/)) {
        // hard-break tokens wider than the column (long URLs)
        while (f.widthOfTextAtSize(word, size) > width) {
          let n = word.length;
          while (n > 1 && f.widthOfTextAtSize(word.slice(0, n), size) > width) n--;
          if (line) { out.push(line); line = ""; }
          out.push(word.slice(0, n)); word = word.slice(n);
        }
        const test = line ? `${line} ${word}` : word;
        if (f.widthOfTextAtSize(test, size) > width && line) { out.push(line); line = word; } else line = test;
      }
      out.push(line);
    }
    return out;
  };
  const ensure = (h: number) => { if (y - h < M + 30) newPage(); };
  const text = (t: string, o: { f?: PDFFont; size?: number; color?: RGB; x?: number; width?: number; gap?: number } = {}) => {
    const f = o.f ?? font, size = o.size ?? 9.5, x = o.x ?? M, width = o.width ?? W - M * 2;
    for (const line of wrap(t, f, size, width)) { ensure(size + 4); page.drawText(line, { x, y, size, font: f, color: o.color ?? INK }); y -= size + (o.gap ?? 3.5); }
  };

  // Title block
  const badge = pdfSafe(opts.badge.toUpperCase());
  const bw = bold.widthOfTextAtSize(badge, 7.5) + 14;
  page.drawRectangle({ x: M, y: y - 4, width: bw, height: 15, color: BLUE_LIGHT, borderColor: rgb(0.74, 0.84, 1), borderWidth: 0.6 });
  page.drawText(badge, { x: M + 7, y: y + 0.5, size: 7.5, font: bold, color: BLUE });
  y -= 24;
  text(opts.title, { f: bold, size: 16, gap: 6 });
  text(opts.subtitle, { size: 9, color: MUTED });
  y -= 6;

  // Official source call-to-action (clickable)
  if (opts.sourceUrl) {
    ensure(46);
    const boxH = 38;
    page.drawRectangle({ x: M, y: y - boxH + 10, width: W - M * 2, height: boxH, color: BLUE_LIGHT, borderColor: rgb(0.74, 0.84, 1), borderWidth: 0.8 });
    page.drawRectangle({ x: M, y: y - boxH + 10, width: 4, height: boxH, color: BLUE });
    page.drawText("OFFICIAL SOURCE" + (opts.sourceName ? `  -  ${pdfSafe(opts.sourceName)}`.slice(0, 80) : ""), { x: M + 14, y: y - 4, size: 7.5, font: bold, color: MUTED });
    const url = pdfSafe(opts.sourceUrl);
    const shown = url.length > 92 ? url.slice(0, 89) + "..." : url;
    page.drawText(shown, { x: M + 14, y: y - 18, size: 9, font: bold, color: BLUE });
    const btn = "Open official notice >";
    const btnW = bold.widthOfTextAtSize(btn, 8) + 16;
    page.drawRectangle({ x: W - M - btnW - 8, y: y - 22, width: btnW, height: 18, color: BLUE });
    page.drawText(btn, { x: W - M - btnW, y: y - 16, size: 8, font: bold, color: rgb(1, 1, 1) });
    link(page, M, y - boxH + 10, W - M * 2, boxH, opts.sourceUrl);
    y -= boxH + 8;
  }

  for (const s of opts.sections) {
    ensure(48);
    y -= 4;
    page.drawRectangle({ x: M, y: y - 3, width: 3, height: 14, color: GOLD });
    page.drawText(pdfSafe(s.heading), { x: M + 10, y, size: 11.5, font: bold, color: NAVY });
    y -= 10;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: LINE });
    y -= 13;
    (s.rows ?? []).forEach((row, i) => {
      const [k, v, url] = row as [string, string, string | null | undefined];
      const lines = wrap(v || "-", url ? bold : font, 9.5, W - M * 2 - 160);
      const h = lines.length * 13 + 5;
      ensure(h);
      if (i % 2 === 0) page.drawRectangle({ x: M, y: y - h + 12, width: W - M * 2, height: h, color: rgb(0.965, 0.976, 1) });
      page.drawText(pdfSafe(k).toUpperCase(), { x: M + 8, y, size: 7.5, font: bold, color: MUTED });
      const top = y;
      for (const l of lines) { page.drawText(l, { x: M + 160, y, size: 9.5, font: url ? bold : font, color: url ? BLUE : INK }); y -= 13; }
      if (url) {
        page.drawLine({ start: { x: M + 160, y: y + 11 }, end: { x: M + 160 + Math.min(bold.widthOfTextAtSize(lines[lines.length - 1], 9.5), W - M * 2 - 160), y: y + 11 }, thickness: 0.5, color: BLUE });
        link(page, M + 156, y + 8, W - M * 2 - 156, top - y + 6, url);
      }
      y -= 5;
    });
    for (const p of s.paragraphs ?? []) { text(p); y -= 3; }
    for (const q of s.quotes ?? []) {
      text(q.label, { f: bold, size: 9, color: NAVY });
      text(`"${q.text}"`, { x: M + 12, width: W - M * 2 - 12, color: rgb(0.2, 0.27, 0.4), size: 9 });
      text(q.source, { x: M + 12, size: 7.5, color: MUTED });
      y -= 4;
    }
    y -= 8;
  }

  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: 38 }, end: { x: W - M, y: 38 }, thickness: 0.5, color: LINE });
    p.drawText(pdfSafe(opts.footer).slice(0, 140), { x: M, y: 26, size: 6.8, font, color: MUTED });
    if (opts.platformUrl) {
      const t = "View on NIKSOL Intelligence";
      p.drawText(t, { x: M, y: 16, size: 7, font: bold, color: BLUE });
      link(p, M, 13, bold.widthOfTextAtSize(t, 7), 10, opts.platformUrl);
    }
    const n = `Page ${i + 1} of ${pages.length}`;
    p.drawText(n, { x: W - M - font.widthOfTextAtSize(n, 7), y: 16, size: 7, font, color: MUTED });
  });
  return doc.save();
}
