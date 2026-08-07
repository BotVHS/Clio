/**
 * Scraper de retribucions dels càrrecs electes. Girona, Lleida i Tarragona
 * comparteixen la mateixa plantilla (Consorci AOC, seu-e.cat) amb una taula
 * HTML de columnes: nom / grup polític / govern-oposició / càrrec / règim de
 * dedicació / retribució anual bruta / indemnització per assistències.
 * Barcelona té web pròpia — s'aplica el mateix parser genèric per si la
 * pàgina exposa una taula equivalent; si no en troba cap, retorna 0 files
 * (fallada silenciosa, no trenca el sync de la resta de datasets).
 */

import * as cheerio from "cheerio";

export interface DiputacioRetribucioURL {
  slug: string;
  url: string;
}

export const RETRIBUCIONS_URLS: DiputacioRetribucioURL[] = [
  { slug: "barcelona", url: "https://transparencia.diba.cat/ca/retribucions-membres-electes" },
  {
    slug: "girona",
    url: "https://seu-e.cat/ca/web/ddgi/govern-obert-i-transparencia/informacio-institucional-i-organitzativa/organitzacio-politica-i-retribucions/retribucions-alts-carrecs-207",
  },
  {
    slug: "lleida",
    url: "https://seu-e.cat/ca/web/diputaciolleida/govern-obert-i-transparencia/informacio-institucional-i-organitzativa/organitzacio-politica-i-retribucions/alts-carrecs-personal-directiu-i-carrecs-eventuals",
  },
  {
    slug: "tarragona",
    url: "https://www.seu-e.cat/ca/web/dipta/govern-obert-i-transparencia/informacio-institucional-i-organitzativa/organitzacio-politica-i-retribucions/retribucions-alts-carrecs-198",
  },
];

export interface RetribucioRow {
  nom: string;
  grupPolitic: string | null;
  carrec: string | null;
  regimDedicacio: string | null;
  importAnualBrut: number | null;
  dietaPerSessio: number | null;
}

function parseImport(text: string): number | null {
  const cleaned = text.replace(/[^\d,.\-]/g, "").trim();
  if (!cleaned || cleaned === "-" || cleaned === "—") return null;
  // Format català: milers amb punt, decimals amb coma → 93.810,42 → 93810.42
  const normalized = cleaned.replace(/\./g, "").replace(",", ".");
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

function headerIndex(headers: string[], ...patterns: string[]): number {
  return headers.findIndex((h) => patterns.some((p) => h.includes(p)));
}

/** Descarrega i parseja la taula de retribucions d'una única URL. */
export async function scrapeRetribucionsUrl(url: string): Promise<RetribucioRow[]> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(30_000),
    headers: { "User-Agent": "Mozilla/5.0 (compatible; ClioBot/1.0)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} a ${url}`);
  const html = await res.text();
  const $ = cheerio.load(html);

  const rows: RetribucioRow[] = [];

  $("table").each((_, table) => {
    const $table = $(table);
    const headerCells = $table
      .find("thead th, thead td, tr:first-child th")
      .map((__, el) => $(el).text().trim().toLowerCase())
      .get();
    if (headerCells.length === 0) return;

    const idxNom = headerIndex(headerCells, "diputat", "regidor", "nom", "relació de diputats", "relació de regidors");
    const idxRetribucio = headerIndex(headerCells, "retribu");
    // Si la taula no té ni nom ni retribució identificables, no és la que busquem.
    if (idxNom === -1 || idxRetribucio === -1) return;

    const idxGrup = headerIndex(headerCells, "grup");
    const idxCarrec = headerIndex(headerCells, "càrrec", "carrec");
    const idxDedicacio = headerIndex(headerCells, "dedicació", "dedicacio");
    const idxDieta = headerIndex(headerCells, "indemnitza", "assist", "dieta");

    const bodyRows = $table.find("tbody tr").length
      ? $table.find("tbody tr")
      : $table.find("tr").slice(1);

    bodyRows.each((__, tr) => {
      const cells = $(tr)
        .find("td")
        .map((___, td) => $(td).text().trim())
        .get();
      if (cells.length === 0) return;
      const nom = cells[idxNom];
      if (!nom) return;

      rows.push({
        nom,
        grupPolitic: idxGrup >= 0 ? cells[idxGrup] || null : null,
        carrec: idxCarrec >= 0 ? cells[idxCarrec] || null : null,
        regimDedicacio: idxDedicacio >= 0 ? cells[idxDedicacio] || null : null,
        importAnualBrut: idxRetribucio >= 0 ? parseImport(cells[idxRetribucio] ?? "") : null,
        dietaPerSessio: idxDieta >= 0 ? parseImport(cells[idxDieta] ?? "") : null,
      });
    });
  });

  return rows;
}
