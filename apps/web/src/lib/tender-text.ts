import "server-only";
import type { Tx } from "./db";

/** All text available for a tender: the notice itself plus the org's extracted documents (with page numbers). */
export async function tenderTexts(tx: Tx, orgId: string, tenderId: string) {
  const [t] = await tx`select title, description, description_original, contact from public.tenders where id = ${tenderId}`;
  if (!t) return null;
  const docs: { text: string; source: string; page: number | null }[] = [{ text: `${t.title}.\n${t.description ?? ""}`, source: "Official notice", page: null }];
  if (t.description_original && t.description_original !== t.description) docs.push({ text: t.description_original, source: "Official notice (original language)", page: null });
  const pages = await tx`
    select d.title, p.page_number, p.content as text from public.document_pages p join public.documents d on d.id = p.document_id
    where d.organization_id = ${orgId} and d.tender_id = ${tenderId} and d.status = 'extracted' order by d.created_at, p.page_number limit 400`;
  for (const p of pages) docs.push({ text: p.text, source: p.title, page: p.page_number });
  return docs;
}
