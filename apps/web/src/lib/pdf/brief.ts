import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";

/** Standard PDF fonts are WinAnsi only; fold everything else to a safe approximation. */
export function pdfSafe(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...").replace(/ /g, " ")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^\x09\x0a\x0d\x20-\x7e¡-ÿ]/g, "?");
}

type Section = { heading: string; rows?: [string, string][]; paragraphs?: string[]; quotes?: { label: string; text: string; source: string }[] };

export async function buildBrief(opts: { title: string; subtitle: string; badge: string; sections: Section[]; footer: string }) {
  const doc = await PDFDocument.create();
  doc.setTitle(pdfSafe(opts.title).slice(0, 200));
  doc.setProducer("NIKSOL INTELLIGENCE");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 48;
  const navy = rgb(0.03, 0.094, 0.149), emerald = rgb(0.086, 0.639, 0.42), muted = rgb(0.39, 0.45, 0.55), orange = rgb(1, 0.55, 0.12), blue = rgb(0.18, 0.5, 0.93);
  let page: PDFPage = doc.addPage([W, H]);
  const pages: PDFPage[] = [page];

  const header = (p: PDFPage) => {
    p.drawRectangle({ x: 0, y: H - 64, width: W, height: 64, color: navy });
    p.drawSvgPath("M50 5 L71 17 L39 34.5 L57 50.5 L22 69.5 L11 63 L11 28.5 Z", { x: M - 4, y: H - 10, scale: 0.44, color: blue });
    p.drawSvgPath("M89 37 L89 71.5 L50 95 L29 83 L61 65.5 L43 49.5 L78 30.5 Z", { x: M - 4, y: H - 10, scale: 0.44, color: orange });
    p.drawText("NIKSOL", { x: M + 44, y: H - 32, size: 15, font: bold, color: rgb(1, 1, 1) });
    p.drawText("INTELLIGENCE  -  Tender brief", { x: M + 44, y: H - 46, size: 8, font: bold, color: orange });
  };
  header(page);
  let y = H - 92;

  const wrap = (text: string, f: PDFFont, size: number, width: number) => {
    const out: string[] = [];
    for (const para of pdfSafe(text).split(/\n/)) {
      let line = "";
      for (const word of para.split(/\s+/)) {
        const test = line ? `${line} ${word}` : word;
        if (f.widthOfTextAtSize(test, size) > width && line) { out.push(line); line = word; }
        else line = test;
      }
      out.push(line);
    }
    return out;
  };
  const ensure = (h: number) => {
    if (y - h < M + 20) { page = doc.addPage([W, H]); pages.push(page); header(page); y = H - 92; }
  };
  const text = (t: string, o: { f?: PDFFont; size?: number; color?: RGB; x?: number; width?: number; gap?: number } = {}) => {
    const f = o.f ?? font, size = o.size ?? 9.5, x = o.x ?? M, width = o.width ?? W - M * 2;
    for (const line of wrap(t, f, size, width)) { ensure(size + 4); page.drawText(line, { x, y, size, font: f, color: o.color ?? navy }); y -= size + (o.gap ?? 3.5); }
  };

  text(opts.badge.toUpperCase(), { f: bold, size: 8, color: emerald });
  y -= 2;
  text(opts.title, { f: bold, size: 15, gap: 5 });
  text(opts.subtitle, { size: 9, color: muted });
  y -= 8;
  for (const s of opts.sections) {
    ensure(40);
    page.drawLine({ start: { x: M, y: y + 4 }, end: { x: W - M, y: y + 4 }, thickness: 0.5, color: rgb(0.89, 0.91, 0.94) });
    y -= 10;
    text(s.heading, { f: bold, size: 11, color: emerald });
    y -= 2;
    for (const [k, v] of s.rows ?? []) {
      const lines = wrap(v || "-", font, 9.5, W - M * 2 - 150);
      ensure(Math.min(lines.length, 3) * 13);
      page.drawText(pdfSafe(k), { x: M, y, size: 8.5, font: bold, color: muted });
      for (const l of lines) { ensure(13); page.drawText(l, { x: M + 150, y, size: 9.5, font, color: navy }); y -= 13; }
    }
    for (const p of s.paragraphs ?? []) { text(p); y -= 3; }
    for (const q of s.quotes ?? []) {
      text(q.label, { f: bold, size: 9 });
      text(`"${q.text}"`, { x: M + 10, width: W - M * 2 - 10, color: rgb(0.2, 0.27, 0.36), size: 9 });
      text(q.source, { x: M + 10, size: 7.5, color: muted });
      y -= 4;
    }
    y -= 6;
  }
  pages.forEach((p, i) => {
    p.drawText(pdfSafe(opts.footer).slice(0, 150), { x: M, y: 24, size: 7, font, color: muted });
    p.drawText(`Page ${i + 1} of ${pages.length}`, { x: W - M - 50, y: 24, size: 7, font, color: muted });
  });
  return doc.save();
}
