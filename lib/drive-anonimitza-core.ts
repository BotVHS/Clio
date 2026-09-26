/**
 * Anonimització de documents del Drive — lògica PURA (testejada).
 *
 *  - redactText: substitueix valors exactes en text pla (.txt/.md/.csv, PDF simplificat)
 *  - redactDocxXml: substitueix valors dins els XML d'un .docx tenint en compte
 *    que Word parteix el text en diverses "runs" (<w:t>): el text es reconstrueix
 *    per paràgraf, es busquen les coincidències i es tornen a repartir.
 *  - isLocalOllamaHost: garantia que la detecció de noms amb LLM NOMÉS s'envia
 *    a un Ollama local / de xarxa privada (mai a un servei extern).
 *  - validateRevisio: validació del cos de la petició POST .../anonimitza.
 */

import { PII_TIPUS, type PiiTipus } from "./pii-detector";

export const MARCA_DOCX = "█████";
export const MARCA_TEXT = "[ANONIMITZAT]";
export const AVIS_PDF = "Versió anonimitzada — format simplificat";
export const NOTA_REVISIO = "Revisió humana obligatòria: còpia anonimitzada automàticament, cal verificar-la abans de difondre-la.";
export const TAG_ANONIMITZAT = "anonimitzat";
export const TAG_REVISIO = "revisió humana obligatòria";

export const MAX_REVISIO_ITEMS = 2000;
export const MAX_VALOR_LEN = 300;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Valors únics no buits, del més llarg al més curt (un valor contingut en un altre no el trenca). */
function normalizeValues(valors: readonly string[]): string[] {
  return Array.from(new Set(valors.map((v) => v.trim()).filter((v) => v.length >= 2))).sort((a, b) => b.length - a.length);
}

/** Rangs [start, end) no solapats de totes les aparicions dels valors dins `text`. */
export function findRanges(text: string, valors: readonly string[]): Array<[number, number]> {
  const vals = normalizeValues(valors);
  if (!vals.length || !text) return [];
  const re = new RegExp(vals.map(escapeRegExp).join("|"), "g");
  const out: Array<[number, number]> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    out.push([m.index, m.index + m[0].length]);
  }
  return out;
}

export function redactText(text: string, valors: readonly string[], marca = MARCA_TEXT): { text: string; count: number } {
  const ranges = findRanges(text, valors);
  if (!ranges.length) return { text, count: 0 };
  let out = "";
  let pos = 0;
  for (const [s, e] of ranges) {
    out += text.slice(pos, s) + marca;
    pos = e;
  }
  return { text: out + text.slice(pos), count: ranges.length };
}

// ─── DOCX ───────────────────────────────────────────────────────────────────

function xmlDecode(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");
}

export function xmlEncode(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Anonimitza un XML de WordprocessingML (document.xml, header*.xml…).
 * El text de tots els <w:t> es concatena; els límits de paràgraf (</w:p>),
 * tabulacions i salts actuen de separador (cap coincidència els travessa).
 * Cada coincidència es substitueix per `marca` a la primera run on comença;
 * la resta de caràcters de la coincidència s'eliminen de les runs següents.
 */
export function redactDocxXml(xml: string, valors: readonly string[], marca = MARCA_DOCX): { xml: string; count: number } {
  const TOKEN = /<w:t(\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:t(\s[^>]*)?\/>|<\/w:p>|<w:tab\/>|<w:br(?:\s[^>]*)?\/>|<w:cr\/>/g;
  interface TNode { tokenStart: number; tokenEnd: number; attrs: string; start: number; end: number }
  const nodes: TNode[] = [];
  let full = "";
  let m: RegExpExecArray | null;
  while ((m = TOKEN.exec(xml)) !== null) {
    if (m[0].startsWith("<w:t") && m[2] !== undefined) {
      const text = xmlDecode(m[2]);
      nodes.push({ tokenStart: m.index, tokenEnd: m.index + m[0].length, attrs: m[1] ?? "", start: full.length, end: full.length + text.length });
      full += text;
    } else if (!m[0].startsWith("<w:t")) {
      full += "\n"; // separador (no pertany a cap run)
    }
  }
  const ranges = findRanges(full, valors).filter(([s, e]) => !full.slice(s, e).includes("\n"));
  if (!ranges.length) return { xml, count: 0 };

  // Per caràcter: què queda a la sortida (marca al primer, buit a la resta)
  const out: string[] = Array.from({ length: full.length }, (_, i) => full[i]);
  for (const [s, e] of ranges) {
    out[s] = marca;
    for (let i = s + 1; i < e; i++) out[i] = "";
  }

  let result = "";
  let pos = 0;
  for (const n of nodes) {
    const newText = out.slice(n.start, n.end).join("");
    const original = full.slice(n.start, n.end);
    result += xml.slice(pos, n.tokenStart);
    if (newText === original) {
      result += xml.slice(n.tokenStart, n.tokenEnd);
    } else {
      // xml:space="preserve": els espais als extrems són significatius
      const attrs = /xml:space=/.test(n.attrs) ? n.attrs : `${n.attrs} xml:space="preserve"`;
      result += `<w:t${attrs}>${xmlEncode(newText)}</w:t>`;
    }
    pos = n.tokenEnd;
  }
  result += xml.slice(pos);

  // Segona passada (atributs, codis de camp HYPERLINK "mailto:…", etc.) només
  // per a valors prou específics per no trencar noms d'etiquetes/atributs XML.
  const specific = normalizeValues(valors).filter((v) => v.length >= 6 && /[\d@]/.test(v));
  for (const v of specific) {
    const enc = xmlEncode(v);
    if (result.includes(enc)) result = result.split(enc).join(xmlEncode(marca));
  }
  return { xml: result, count: ranges.length };
}

/** Fitxers d'un .docx que poden contenir text de l'usuari. */
export function isDocxTextPart(name: string): boolean {
  return /^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/.test(name);
}

/** Buida autor/últim editor de docProps/core.xml (metadades personals). */
export function scrubCoreXml(xml: string): string {
  return xml
    .replace(/(<dc:creator(?:\s[^>]*)?>)[\s\S]*?(<\/dc:creator>)/g, "$1$2")
    .replace(/(<cp:lastModifiedBy(?:\s[^>]*)?>)[\s\S]*?(<\/cp:lastModifiedBy>)/g, "$1$2");
}

// ─── Nom del fitxer ─────────────────────────────────────────────────────────

/** "informe.docx" → "informe (anonimitzat).docx"; PDF → sempre .pdf. */
export function anonymizedName(nom: string): string {
  const dot = nom.lastIndexOf(".");
  if (dot <= 0) return `${nom} (anonimitzat)`;
  return `${nom.slice(0, dot)} (anonimitzat)${nom.slice(dot)}`;
}

export type AnonFormat = "docx" | "text" | "pdf";

export function anonFormatOf(nom: string, mimetype: string | null): AnonFormat | null {
  const ext = nom.toLowerCase().split(".").pop() ?? "";
  const mime = (mimetype ?? "").toLowerCase();
  if (ext === "docx" || mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "docx";
  if (ext === "pdf" || mime === "application/pdf") return "pdf";
  if (["txt", "md", "csv"].includes(ext) || mime === "text/plain" || mime === "text/markdown" || mime === "text/csv") return "text";
  return null;
}

// ─── LLM local ──────────────────────────────────────────────────────────────

/**
 * Cert si l'URL d'Ollama apunta a una màquina local o de xarxa privada
 * (loopback, RFC 1918, link-local, noms sense domini com "ollama" de Docker,
 * *.local / *.internal / *.lan). Els noms de persones d'un document de partit
 * no poden sortir mai cap a un servei extern.
 */
export function isLocalOllamaHost(url: string | undefined | null): boolean {
  if (!url) return true; // per defecte http://localhost:11434
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, "");
  } catch {
    return false;
  }
  if (host === "localhost" || host === "::1" || host.endsWith(".localhost")) return true;
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) return true;
  const m172 = /^172\.(\d+)\./.exec(host);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  if (/^f[cd][0-9a-f]{2}:/.test(host) || /^fe80:/.test(host)) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":")) return false; // IP pública
  if (!host.includes(".")) return true; // nom de servei intern (Docker/Compose)
  return /\.(local|internal|lan|home\.arpa)$/.test(host);
}

/**
 * Parseja la resposta JSON de l'LLM ({"noms": [...]}) i es queda només amb
 * noms plausibles que apareixen literalment al text.
 */
const UPPER_START = new RegExp("^\\p{Lu}", "u");

export function parseLlmNames(raw: string | null, text: string, max = 100): string[] {
  if (!raw) return [];
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return []; }
  const list = Array.isArray(data) ? data : (data as { noms?: unknown })?.noms;
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const n of list) {
    if (typeof n !== "string") continue;
    const v = n.trim().replace(/\s+/g, " ");
    if (v.length < 4 || v.length > 80) continue;
    if (!UPPER_START.test(v) || !/\s/.test(v)) continue; // nom + cognom
    if (!text.includes(v)) continue;
    out.add(v);
    if (out.size >= max) break;
  }
  return Array.from(out);
}

// ─── Validació de la revisió ────────────────────────────────────────────────

export interface RevisioItem {
  tipus: PiiTipus;
  valor: string;
  accio: "ocultar" | "mantenir";
}

export function validateRevisio(body: unknown): { ok: true; items: RevisioItem[] } | { ok: false; error: string } {
  const revisio = (body as { revisio?: unknown } | null)?.revisio;
  if (!Array.isArray(revisio)) return { ok: false, error: "Cal indicar la revisió (revisio)" };
  if (revisio.length > MAX_REVISIO_ITEMS) return { ok: false, error: "Massa elements a la revisió" };
  const items: RevisioItem[] = [];
  for (const r of revisio) {
    if (!r || typeof r !== "object") return { ok: false, error: "Element de revisió invàlid" };
    const { tipus, valor, accio } = r as Record<string, unknown>;
    if (typeof tipus !== "string" || !PII_TIPUS.includes(tipus as PiiTipus)) return { ok: false, error: "Tipus invàlid" };
    if (typeof valor !== "string" || !valor.trim() || valor.length > MAX_VALOR_LEN) return { ok: false, error: "Valor invàlid" };
    if (accio !== "ocultar" && accio !== "mantenir") return { ok: false, error: "Acció invàlida" };
    items.push({ tipus: tipus as PiiTipus, valor, accio });
  }
  if (!items.some((i) => i.accio === "ocultar")) return { ok: false, error: "No hi ha cap element per ocultar" };
  return { ok: true, items };
}

/** Text pla → latin-1 segur per a les fonts estàndard de jsPDF. */
export function toPdfSafeText(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/ /g, " ")
    .replace(/[^\n\t\x20-\x7E¡-ÿ]/g, "?");
}
