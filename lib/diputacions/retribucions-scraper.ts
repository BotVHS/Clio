/**
 * Scraper de retribucions de càrrecs electes (i personal eventual quan la
 * pàgina el publica). Verificat en viu (2026-10) amb fixtures a
 * __tests__/fixtures/institucions/retribucions-*.html:
 *
 *  - Girona/Tarragona/Lleida (plantilla seu-e.cat de l'AOC): taules HTML amb la
 *    capçalera en qualsevol fila (sovint hi ha una fila de títol abans), noms en
 *    una o dues columnes (Nom + Cognoms) i imports en format català.
 *  - Barcelona (diba.cat/web/ladiputacio/retribucions-electes): taules
 *    «Càrrec | Electes | Codi retributiu» (noms separats per <br>, amb el % de
 *    dedicació parcial entre parèntesis) + taula de codis amb la retribució
 *    bruta MENSUAL → s'estima l'anual × 14 pagues (es desa a `notes`).
 */

import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";
import { fetchText } from "./http";

export interface RetribucioRow {
  nom: string;
  tipus: "ELECTE" | "EVENTUAL";
  grupPolitic: string | null;
  carrec: string | null;
  regimDedicacio: string | null;
  dedicacioPct: number | null;
  importAnualBrut: number | null;
  dietaPerSessio: number | null;
  notes: string | null;
}

/** Import en format català: "93.810,42 €", "76.476.49 €" (errada de la font), "75.500 €". */
export function parseImport(text: string): number | null {
  const m = text.replace(/\s/g, "").match(/-?\d[\d.,]*/);
  if (!m) return null;
  let s = m[0];
  if (s.includes(",")) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else {
    const parts = s.split(".");
    // "76.476.49": l'últim grup de 2 xifres són decimals; "75.500": milers
    if (parts.length > 1 && parts[parts.length - 1].length === 2) s = parts.slice(0, -1).join("") + "." + parts[parts.length - 1];
    else s = parts.join("");
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function netejaCel(text: string): string {
  return text.replace(/ /g, " ").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

function celText($: cheerio.CheerioAPI, el: AnyNode): string {
  const c = $(el).clone();
  c.find("br").replaceWith("\n");
  c.find("p, li, div").each((_, p) => {
    $(p).append("\n");
  });
  return netejaCel(c.text());
}

function filesTaula($: cheerio.CheerioAPI, table: Element): string[][] {
  // Només files i cel·les pròpies (hi ha taules niuades de maquetació)
  return $(table)
    .find("tr")
    .filter((_, tr) => $(tr).closest("table").get(0) === table)
    .map((_, tr) => [$(tr).children("th, td").map((__, td) => celText($, td)).get()])
    .get() as string[][];
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

function idx(headers: string[], test: (h: string) => boolean): number {
  return headers.findIndex((h) => test(norm(h)));
}

function pctDe(text: string): number | null {
  const m = text.match(/(\d{1,3})\s*%/);
  return m ? Number(m[1]) : null;
}

/** Parser genèric (plantilla AOC seu-e.cat i similars). */
export function parseRetribucionsGeneric(html: string): RetribucioRow[] {
  const $ = cheerio.load(html);
  const out: RetribucioRow[] = [];
  $("table").each((_, table) => {
    const files = filesTaula($, table as Element);
    // Títol de la taula: <caption> o l'element just anterior (si és curt)
    const anterior = $(table).prev().text().replace(/\s+/g, " ").trim();
    let titol = $(table).children("caption").text().replace(/\s+/g, " ").trim() || (anterior.length <= 200 ? anterior : "");
    let hIdx = -1;
    for (let i = 0; i < Math.min(files.length, 6); i++) {
      const f = files[i].map(norm);
      const cImport = f.findIndex((h) => /retribu|import brut|bruta anual|assignaci/.test(h));
      const cNom = f.findIndex((h, j) => j !== cImport && /^nom\b|diputat|electe|denominaci|regidor/.test(h) && !/nomenament/.test(h));
      if (cImport >= 0 && cNom >= 0 && f.filter(Boolean).length >= 2) {
        hIdx = i;
        break;
      }
      if (files[i].filter(Boolean).length === 1) titol = files[i].filter(Boolean)[0];
    }
    if (hIdx < 0) return;
    const h = files[hIdx];
    const iNom = idx(h, (x) => (/^nom\b|diputat|electe|denominaci|regidor/.test(x)) && !/nomenament/.test(x));
    const iCognoms = idx(h, (x) => /^cognoms?\b/.test(x));
    const iImport = idx(h, (x) => /retribu|import brut|bruta anual|assignaci/.test(x) && !/assistenc/.test(x));
    const iGrup = idx(h, (x) => /grup/.test(x));
    const iCarrec = idx(h, (x) => /carrec/.test(x) && !/diputat/.test(x));
    const iDedic = idx(h, (x) => /dedicaci/.test(x));
    const iDieta = idx(h, (x) => /indemnitz|assistenc|dieta/.test(x));
    const eventual = /eventual/.test(norm(titol)) || /denominaci/.test(norm(h[iNom] ?? ""));
    const dedicTitol = /exclusiva/.test(norm(titol)) ? "exclusiva" : /parcial/.test(norm(titol)) ? "parcial" : null;

    for (const cells of files.slice(hIdx + 1)) {
      if (cells.length < 2) continue;
      let nom = (cells[iNom] ?? "").replace(/\n/g, " ").trim();
      if (iCognoms >= 0 && cells[iCognoms]) nom = `${nom} ${cells[iCognoms].replace(/\n/g, " ")}`.trim();
      if (!nom || /^total/i.test(nom)) continue;
      const imp = iImport >= 0 ? parseImport(cells[iImport] ?? "") : null;
      const regim = iDedic >= 0 ? (cells[iDedic] || null) : dedicTitol;
      out.push({
        nom: nom.slice(0, 200),
        tipus: eventual ? "EVENTUAL" : "ELECTE",
        grupPolitic: iGrup >= 0 ? cells[iGrup] || null : null,
        carrec: iCarrec >= 0 ? (cells[iCarrec] || "").replace(/\n/g, " · ") || null : eventual ? nom : null,
        regimDedicacio: regim,
        dedicacioPct: pctDe(titol) ?? pctDe(regim ?? "") ?? (regim && /exclusiva/i.test(regim) ? 100 : null),
        importAnualBrut: imp,
        dietaPerSessio: iDieta >= 0 ? parseImport(cells[iDieta] ?? "") : null,
        notes: null,
      });
    }
  });
  return dedup(out);
}

/** Parser específic de diba.cat (codis retributius amb imports mensuals). */
export function parseRetribucionsDiba(html: string): RetribucioRow[] {
  const $ = cheerio.load(html);
  const taules = $("table").toArray().map((t) => filesTaula($, t as Element));

  // Codi → { pct → mensual }
  const codis = new Map<string, Map<number, number>>();
  for (const files of taules) {
    const h = (files[0] ?? []).map(norm);
    if (!(h.some((x) => /codi retributiu/.test(x)) && h.some((x) => /mensual/.test(x)))) continue;
    for (const f of files.slice(1)) {
      const codi = (f[0] ?? "").trim();
      if (!/^[A-Z]\d/.test(codi)) continue;
      const m = new Map<number, number>();
      for (const linia of (f[1] ?? "").split("\n")) {
        const imp = parseImport(linia);
        if (imp) m.set(pctDe(linia) ?? 100, imp);
      }
      codis.set(codi, m);
    }
  }

  const out: RetribucioRow[] = [];
  for (const files of taules) {
    const h = (files[0] ?? []).map(norm);
    const iCarrec = h.findIndex((x) => /carrec/.test(x));
    const iElectes = h.findIndex((x) => /electes/.test(x));
    if (iCarrec < 0 || iElectes < 0) continue;
    const iCodi = h.findIndex((x) => /codi retributiu/.test(x));
    for (const f of files.slice(1)) {
      const carrec = (f[iCarrec] ?? "").replace(/\n/g, " ").trim();
      const codi = iCodi >= 0 ? (f[iCodi] ?? "").trim() : "";
      for (const linia of (f[iElectes] ?? "").split("\n")) {
        const nom = linia.replace(/\(\s*\d{1,3}\s*%\s*\)/, "").trim();
        if (!nom || nom.length < 4) continue;
        const pct = pctDe(linia) ?? (codi ? 100 : null);
        const mensuals = codis.get(codi);
        const mensual = mensuals ? mensuals.get(pct ?? 100) ?? (mensuals.size === 1 ? Array.from(mensuals.values())[0] : null) : null;
        out.push({
          nom: nom.slice(0, 200),
          tipus: "ELECTE",
          grupPolitic: null,
          carrec: carrec.slice(0, 300) || null,
          regimDedicacio: codi ? (pct && pct < 100 ? `parcial (${pct}%)` : "exclusiva") : "sense dedicació",
          dedicacioPct: codi ? pct : null,
          importAnualBrut: mensual ? Math.round(mensual * 14 * 100) / 100 : null,
          dietaPerSessio: null,
          notes: mensual ? `Codi ${codi}: ${mensual.toLocaleString("ca-ES")} € bruts mensuals × 14 pagues (estimació)` : codi ? `Codi ${codi}` : null,
        });
      }
    }
  }
  return dedup(out);
}

function dedup(rows: RetribucioRow[]): RetribucioRow[] {
  const vist = new Map<string, RetribucioRow>();
  for (const r of rows) {
    const k = norm(r.nom);
    const prev = vist.get(k);
    if (!prev || (r.importAnualBrut ?? 0) > (prev.importAnualBrut ?? 0)) vist.set(k, r);
  }
  return Array.from(vist.values());
}

export function parseRetribucions(html: string, url: string): RetribucioRow[] {
  if (/diba\.cat/.test(url) && /codi retributiu/i.test(html)) return parseRetribucionsDiba(html);
  return parseRetribucionsGeneric(html);
}

/** Descarrega i parseja una URL de retribucions. */
export async function scrapeRetribucionsUrl(url: string): Promise<RetribucioRow[]> {
  return parseRetribucions(await fetchText(url), url);
}
