/**
 * Scraper de metadades d'actes de Ple/Junta de Govern. Verificat en viu
 * (2026-08) només per a Girona (taula amb enllaços PDF a
 * ddgi.cat/web/nivell/330). Barcelona (via l'eina CIDO) i Tarragona/Lleida
 * no tenen una font prou confirmada en aquesta primera versió — es deixen
 * fora conscientment (millor no sincronitzar res que sincronitzar dades
 * incorrectes) i es poden afegir més endavant seguint el mateix patró.
 *
 * Només llegeix la primera pàgina del llistat (les entrades més recents) —
 * com que les actes ja sincronitzades no canvien de data, successives
 * execucions del cron van cobrint l'històric a mesura que naveguem enrere
 * si mai s'implementa paginació; de moment n'hi ha prou per mantenir-se al dia.
 */

import * as cheerio from "cheerio";
import { extractAllPdfText, downloadPdf } from "@/lib/pdf-extract";

export interface ActaSourceConfig {
  slug: string;
  listUrl: string;
}

export const ACTES_SOURCES: ActaSourceConfig[] = [
  { slug: "girona", listUrl: "https://www.ddgi.cat/web/nivell/330/actes-i-ordres-del-dia-del-ple" },
];

export interface ActaRow {
  organ: string;
  titol: string;
  data: Date | null;
  pdfUrl: string;
}

const MESOS: Record<string, number> = {
  gener: 0, febrer: 1, març: 2, marc: 2, abril: 3, maig: 4, juny: 5,
  juliol: 6, agost: 7, setembre: 8, octubre: 9, novembre: 10, desembre: 11,
};

function parseDataDelTitol(titol: string): Date | null {
  const t = titol.toLowerCase();
  const mesMatch = Object.keys(MESOS).find((m) => t.includes(m));
  const anyMatch = t.match(/\b(20\d{2})\b/);
  if (!mesMatch || !anyMatch) return null;
  return new Date(Number(anyMatch[1]), MESOS[mesMatch], 1);
}

function inferOrgan(titol: string): string {
  return /junta de govern/i.test(titol) ? "Junta de Govern" : "Ple";
}

/** Llegeix la pàgina de llistat i retorna les entrades amb enllaç a PDF. */
export async function scrapeActesLlistat(source: ActaSourceConfig): Promise<ActaRow[]> {
  const res = await fetch(source.listUrl, {
    signal: AbortSignal.timeout(30_000),
    headers: { "User-Agent": "Mozilla/5.0 (compatible; ClioBot/1.0)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} a ${source.listUrl}`);
  const html = await res.text();
  const $ = cheerio.load(html);

  const rows: ActaRow[] = [];
  const seen = new Set<string>();

  $("a[href$='.pdf']").each((_, el) => {
    const href = $(el).attr("href");
    if (!href) return;
    const pdfUrl = new URL(href, source.listUrl).toString();
    if (seen.has(pdfUrl)) return;
    seen.add(pdfUrl);

    const titol = $(el).text().trim() || $(el).closest("tr").text().trim().slice(0, 200);
    if (!titol) return;

    rows.push({
      organ: inferOrgan(titol),
      titol,
      data: parseDataDelTitol(titol),
      pdfUrl,
    });
  });

  return rows;
}

/** Descarrega el PDF d'una acta i n'extreu el text (per a embeddings/IA). */
export async function extractActaText(pdfUrl: string): Promise<string | null> {
  try {
    const buffer = await downloadPdf(pdfUrl);
    const text = await extractAllPdfText(buffer);
    return text?.trim() || null;
  } catch {
    return null;
  }
}
