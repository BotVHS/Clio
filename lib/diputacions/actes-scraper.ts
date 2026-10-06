/**
 * Scrapers d'actes i ordres del dia (verificats en viu el 2026-10, fixtures a
 * __tests__/fixtures/institucions/actes-*.html):
 *
 *  - DIBA_SESSIONS (Barcelona): seuelectronica.diba.cat/ca/sessions-ple-{any},
 *    enllaços «18 de desembre - Ordre del dia» / «… - Acta» (+ videoacta).
 *  - PRIMEFACES (Girona): taula PrimeFaces de seu.ddgi.cat. La 1a pàgina ve a
 *    l'HTML; la resta (fins al 2018) s'obté amb el POST AJAX de paginació
 *    (javax.faces.ViewState + galetes de sessió).
 *  - LIFERAY_TAULER (Tarragona): tauler d'anuncis; els anuncis «publicació de
 *    l'acta del Ple / de la Junta de Govern» enllacen el PDF de l'acta.
 *
 * Lleida: cap font pública estable trobada (vegeu FONTS_HTML a cataleg.ts).
 */

import * as cheerio from "cheerio";
import type { FontActes } from "./cataleg";
import { fetchFont, fetchText, USER_AGENT } from "./http";

export interface ActaRow {
  organ: string;
  tipusDocument: "ACTA" | "ORDRE_DIA";
  titol: string;
  data: Date | null;
  pdfUrl: string;
  paginaUrl: string | null;
}

// S'apliquen sobre text sense accents (\b de JS no reconeix «ç» com a lletra)
const MESOS: Array<[RegExp, number]> = [
  [/\bgener\b/, 0], [/\bfebrer\b/, 1], [/\bmarc\b/, 2], [/\babril\b/, 3], [/\bmaig\b/, 4], [/\bjuny\b/, 5],
  [/\bjuliol\b/, 6], [/\bagost\b/, 7], [/\bsetembre\b/, 8], [/\boctubre\b/, 9], [/\bnovembre\b/, 10], [/\bdesembre\b/, 11],
];

/**
 * Data a partir d'un text: «26-06-2026», «08/09/2026», «18 de desembre de 2025»,
 * «Ple ordinari d'abril de 2018» (dia 1). `anyDefecte` per a textos sense any.
 */
export function parseDataText(text: string, anyDefecte?: number): Date | null {
  const t = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2019']/g, " ").replace(/\u00a0/g, " ");
  const num = t.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/);
  if (num) {
    const d = new Date(Date.UTC(Number(num[3]), Number(num[2]) - 1, Number(num[1])));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const mes = MESOS.find(([re]) => re.test(t));
  const anyM = t.match(/\b(19|20)\d{2}\b/);
  const any = anyM ? Number(anyM[0]) : anyDefecte;
  if (!mes || !any) return null;
  const idxMes = t.search(mes[0]);
  const diaM = t.slice(Math.max(0, idxMes - 10), idxMes).match(/(\d{1,2})\s*(de|d)?\s*$/);
  const dia = diaM ? Number(diaM[1]) : 1;
  return new Date(Date.UTC(any, mes[1], dia >= 1 && dia <= 31 ? dia : 1));
}

export function tipusDocument(titol: string): "ACTA" | "ORDRE_DIA" {
  return /ordre del dia|convocat[oò]ria|^convocatoria/i.test(titol) && !/^acta/i.test(titol.trim()) ? "ORDRE_DIA" : "ACTA";
}

export function organDe(titol: string, defecte: string): string {
  if (/junta de govern/i.test(titol)) return "Junta de Govern";
  if (/comissi[oó]/i.test(titol)) return "Comissió";
  if (/\bple\b/i.test(titol)) return "Ple";
  return defecte;
}

const netejaText = (s: string) => s.replace(/ /g, " ").replace(/\s+/g, " ").replace(/\s*-\s*$/, "").trim();

// ─── Barcelona ───────────────────────────────────────────────────────────────

/** «…/ple251218_acta» o «…/260326-pdf» → 2025-12-18 / 2026-03-26 */
export function dataDeUrlDiba(url: string): Date | null {
  const m = url.match(/\/(?:ple)?(\d{2})(\d{2})(\d{2})(?=[_-]|$)/);
  if (!m) return null;
  const d = new Date(Date.UTC(2000 + Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime()) || d.getUTCMonth() !== Number(m[2]) - 1 ? null : d;
}

export function parseDibaSessions(html: string, pageUrl: string, any: number, organ = "Ple"): ActaRow[] {
  const $ = cheerio.load(html);
  const out: ActaRow[] = [];
  const vist = new Set<string>();
  $("a[href*='/documents/']").each((_, a) => {
    const text = netejaText($(a).text());
    const href = $(a).attr("href");
    if (!href || !text || /videoacta/i.test(text)) return;
    const esActa = /\bacta\b/i.test(text);
    const esOrdre = /ordre del dia/i.test(text);
    if (!esActa && !esOrdre) return;
    const pdfUrl = new URL(href, pageUrl).toString();
    const tipus = esOrdre ? "ORDRE_DIA" : "ACTA";
    // Alguna sessió enllaça el mateix PDF com a ordre del dia i com a acta: en queda un (acta)
    if (vist.has(pdfUrl)) {
      const prev = out.find((o) => o.pdfUrl === pdfUrl);
      if (prev && tipus === "ACTA") {
        prev.tipusDocument = "ACTA";
        prev.titol = prev.titol.replace(/^Ordre del dia/, "Acta");
      }
      return;
    }
    vist.add(pdfUrl);
    const data = parseDataText(text, any) ?? dataDeUrlDiba(pdfUrl);
    const quan = text.replace(/[-–]\s*(ordre del dia|acta)\s*$/i, "").replace(/\s*[-–]\s*$/, "").trim();
    out.push({
      organ,
      tipusDocument: tipus,
      titol: `${tipus === "ACTA" ? "Acta" : "Ordre del dia"} del ${organ} de ${quan}${/\d{4}/.test(quan) ? "" : ` de ${any}`}`,
      data,
      pdfUrl,
      paginaUrl: pageUrl,
    });
  });
  return out;
}

async function scrapeDiba(font: Extract<FontActes, { tipus: "DIBA_SESSIONS" }>, complet: boolean): Promise<ActaRow[]> {
  const anyActual = new Date().getUTCFullYear();
  const anys = complet ? Array.from({ length: anyActual - font.anyInici + 1 }, (_, i) => anyActual - i) : [anyActual, anyActual - 1];
  const out: ActaRow[] = [];
  for (const any of anys) {
    const url = font.plantillaUrl.replace("{any}", String(any));
    try {
      out.push(...parseDibaSessions(await fetchText(url), url, any, font.organ));
    } catch (err) {
      // Anys sense pàgina (404) — normal per als més antics
      if (!(err instanceof Error && /HTTP 404/.test(err.message))) throw err;
    }
  }
  return out;
}

// ─── Girona (PrimeFaces) ─────────────────────────────────────────────────────

/** Files d'una taula PrimeFaces (HTML complet o fragment CDATA de la resposta AJAX). */
export function parsePrimefacesFiles(html: string, pageUrl: string, organDefecte: string): ActaRow[] {
  const $ = cheerio.load(html);
  const out: ActaRow[] = [];
  $("tr[data-ri]").each((_, tr) => {
    const enllac = $(tr).find("a.enllacDrecera").first();
    const titol = netejaText(enllac.text()) || netejaText((enllac.attr("title") || "").replace(/^Accedir a la informació del fitxer\s*/i, ""));
    const pdf = $(tr).find("a[href$='.pdf'], a[href*='.pdf?']").first().attr("href");
    if (!titol || !pdf) return;
    const anyCol = Number($(tr).children("td").eq(1).text().trim()) || undefined;
    out.push({
      organ: organDe(titol, organDefecte),
      tipusDocument: tipusDocument(titol),
      titol,
      data: parseDataText(titol, anyCol),
      pdfUrl: new URL(pdf, pageUrl).toString(),
      paginaUrl: enllac.attr("href") ? new URL(enllac.attr("href")!, pageUrl).toString() : pageUrl,
    });
  });
  return out;
}

export function infoPrimefaces(html: string): { viewState: string | null; rowCount: number; rows: number; formId: string | null; tableId: string | null } {
  const vs = html.match(/name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/) || html.match(/id="[^"]*ViewState[^"]*"[^>]*value="([^"]+)"/);
  const rc = html.match(/rowCount:(\d+)/);
  const rows = html.match(/paginator:\{[^}]*rows:(\d+)/);
  const table = html.match(/PrimeFaces\.cw\("DataTable","[^"]+",\{id:"([^"]+)"/);
  return {
    viewState: vs ? vs[1] : null,
    rowCount: rc ? Number(rc[1]) : 0,
    rows: rows ? Number(rows[1]) : 15,
    tableId: table ? table[1] : null,
    formId: table ? table[1].split(":")[0] : null,
  };
}

/** Extreu el fragment HTML d'una partial-response de JSF. */
export function fragmentPartial(xml: string, tableId: string): string {
  const re = new RegExp(`<update id="${tableId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></update>`);
  const m = xml.match(re);
  return m ? `<table><tbody>${m[1]}</tbody></table>` : "";
}

function galetes(res: Response, actuals: Map<string, string>) {
  const h = res.headers as Headers & { getSetCookie?: () => string[] };
  const llista = typeof h.getSetCookie === "function" ? h.getSetCookie() : (res.headers.get("set-cookie") || "").split(/,(?=[^;]+=)/);
  for (const c of llista) {
    const [nv] = c.split(";");
    const i = nv.indexOf("=");
    if (i > 0) actuals.set(nv.slice(0, i).trim(), nv.slice(i + 1).trim());
  }
}

async function scrapePrimefaces(font: Extract<FontActes, { tipus: "PRIMEFACES" }>, complet: boolean): Promise<ActaRow[]> {
  const cookies = new Map<string, string>();
  const res = await fetchFont(font.url);
  galetes(res, cookies);
  const html = await res.text();
  const out = parsePrimefacesFiles(html, font.url, font.organ);
  if (!complet) return out;
  const info = infoPrimefaces(html);
  if (!info.viewState || !info.tableId || !info.formId) return out;
  for (let first = info.rows; first < info.rowCount; first += info.rows) {
    const T = info.tableId;
    const body = new URLSearchParams({
      "javax.faces.partial.ajax": "true",
      "javax.faces.source": T,
      "javax.faces.partial.execute": T,
      "javax.faces.partial.render": T,
      [T]: T,
      [`${T}_pagination`]: "true",
      [`${T}_first`]: String(first),
      [`${T}_rows`]: String(info.rows),
      [`${T}_encodeFeature`]: "true",
      [info.formId]: info.formId,
      "javax.faces.ViewState": info.viewState,
    });
    const r = await fetchFont(font.url, {
      method: "POST",
      body: body.toString(),
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "Faces-Request": "partial/ajax",
        "X-Requested-With": "XMLHttpRequest",
        Cookie: Array.from(cookies.entries()).map(([k, v]) => `${k}=${v}`).join("; "),
      },
      timeoutMs: 60_000,
    });
    galetes(r, cookies);
    const files = parsePrimefacesFiles(fragmentPartial(await r.text(), T), font.url, font.organ);
    if (!files.length) break;
    out.push(...files);
  }
  return out;
}

// ─── Tarragona (tauler d'anuncis Liferay) ────────────────────────────────────

export interface AnunciTauler {
  titol: string;
  url: string;
}

const RE_ANUNCI_ACTA = /acta (del ple|de la junta de govern|de la sessi)/i;

export function parseTaulerLlistat(html: string, pageUrl: string): { anuncis: AnunciTauler[]; plantillaPagina: string | null } {
  const $ = cheerio.load(html);
  const anuncis: AnunciTauler[] = [];
  const vist = new Set<string>();
  $("a[href*='/asset_publisher/'][href*='/content/']").each((_, a) => {
    const titol = netejaText($(a).text());
    const href = $(a).attr("href");
    if (!href || !titol || /^veure$/i.test(titol)) return;
    const url = new URL(href, pageUrl).toString().split("?")[0];
    if (vist.has(url)) return;
    vist.add(url);
    anuncis.push({ titol, url });
  });
  const pag = $("a[href*='_cur=']").map((_, a) => $(a).attr("href")).get().find((h) => /_cur=\d+/.test(h ?? ""));
  return { anuncis, plantillaPagina: pag ? new URL(pag.replace(/&amp;/g, "&"), pageUrl).toString().replace(/(_cur=)\d+/, "$1{n}") : null };
}

export function anuncisActa(anuncis: AnunciTauler[]): AnunciTauler[] {
  return anuncis.filter((a) => RE_ANUNCI_ACTA.test(a.titol) && !/convocat/i.test(a.titol));
}

export function pdfAnunci(html: string, pageUrl: string): string | null {
  const $ = cheerio.load(html);
  const hrefs = $("a[href*='.pdf']").map((_, a) => $(a).attr("href")).get();
  const preferit = hrefs.find((h) => /acta/i.test(decodeURIComponent(h))) ?? hrefs.find((h) => /\/documents\//.test(h));
  return preferit ? new URL(preferit, pageUrl).toString() : null;
}

function titolAnunci(titol: string): string {
  return titol.replace(/^anunci (de la |de )?(publicaci[oó] )?(de )?/i, "").replace(/^l[’']/, "").replace(/^./, (c) => c.toUpperCase());
}

async function scrapeTauler(font: Extract<FontActes, { tipus: "LIFERAY_TAULER" }>, complet: boolean, conegudes: Set<string>): Promise<ActaRow[]> {
  const out: ActaRow[] = [];
  const primera = parseTaulerLlistat(await fetchText(font.url), font.url);
  const pagines: AnunciTauler[][] = [primera.anuncis];
  const maxPag = complet ? font.maxPagines : 6;
  if (primera.plantillaPagina) {
    for (let n = 2; n <= maxPag; n++) {
      const url = primera.plantillaPagina.replace("{n}", String(n));
      const p = parseTaulerLlistat(await fetchText(url), url);
      if (!p.anuncis.length) break;
      pagines.push(p.anuncis);
    }
  }
  for (const anunci of anuncisActa(pagines.flat())) {
    if (conegudes.has(anunci.url)) continue;
    try {
      const pdf = pdfAnunci(await fetchText(anunci.url), anunci.url);
      if (!pdf) continue;
      const titol = titolAnunci(anunci.titol);
      out.push({ organ: organDe(titol, "Ple"), tipusDocument: "ACTA", titol, data: parseDataText(titol), pdfUrl: pdf, paginaUrl: anunci.url });
    } catch {
      /* anunci caducat o caigut: es reintentarà al proper sync */
    }
  }
  return out;
}

// ─── Entrada comuna ──────────────────────────────────────────────────────────

/**
 * Llegeix les actes d'una font. `conegudes`: URLs de pàgina/PDF ja desades
 * (per no tornar a obrir anuncis vistos).
 */
export async function scrapeActes(font: FontActes, opts: { complet: boolean; conegudes?: Set<string> }): Promise<ActaRow[]> {
  switch (font.tipus) {
    case "DIBA_SESSIONS":
      return scrapeDiba(font, opts.complet);
    case "PRIMEFACES":
      return scrapePrimefaces(font, opts.complet);
    case "LIFERAY_TAULER":
      return scrapeTauler(font, opts.complet, opts.conegudes ?? new Set());
  }
}

// ─── Text dels PDFs ──────────────────────────────────────────────────────────

const MAX_PDF_BYTES = Number(process.env.INSTITUCIONS_MAX_PDF_MB || 80) * 1024 * 1024;

/** Descarrega un PDF (amb límit de mida) i n'extreu el text. */
export async function extractActaText(pdfUrl: string): Promise<{ text: string | null; error: string | null }> {
  try {
    const res = await fetchFont(pdfUrl, { timeoutMs: 180_000, headers: { Accept: "application/pdf,*/*", "User-Agent": USER_AGENT } });
    const mida = Number(res.headers.get("content-length") || 0);
    if (mida > MAX_PDF_BYTES) return { text: null, error: `PDF massa gran (${Math.round(mida / 1048576)} MB)` };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_PDF_BYTES) return { text: null, error: `PDF massa gran (${Math.round(buf.length / 1048576)} MB)` };
    if (buf.subarray(0, 5).toString() !== "%PDF-") return { text: null, error: "El document no és un PDF" };
    const { extractAllPdfText } = await import("@/lib/pdf-extract");
    const text = (await extractAllPdfText(buf, { maxPages: 600, timeoutMs: 180_000 })).trim();
    if (text.length < 200) return { text: text || null, error: "PDF sense text (probablement escanejat)" };
    return { text: text.slice(0, 1_500_000), error: null };
  } catch (err) {
    return { text: null, error: err instanceof Error ? err.message.slice(0, 300) : String(err) };
  }
}
