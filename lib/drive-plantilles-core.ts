/**
 * Plantilles de documents del Drive — substitució de marcadors (sense BD).
 * Testejat a __tests__/drive-plantilles.test.ts.
 *
 * Marcadors suportats: {{diputat}}, {{comissio}}, {{legislatura}},
 * {{data_llarga_ca}}, {{num}}, {{grup}}, {{titol}} (s'admeten espais interns:
 * "{{ titol }}"). Els marcadors desconeguts o sense valor es deixen tal qual.
 *
 * .docx: es substitueix directament a l'XML (word/document.xml, capçaleres,
 * peus i notes), conservant el format. Word sovint parteix un marcador en
 * diverses "runs" (<w:r>) quan s'edita: es concatena el text de tots els
 * <w:t> de cada paràgraf, es troben els marcadors i el valor s'escriu al
 * primer <w:t> implicat (que manté el seu format); la resta del marcador
 * s'elimina dels <w:t> següents.
 */

import type JSZipType from "jszip";

export const PLACEHOLDERS = ["diputat", "comissio", "legislatura", "data_llarga_ca", "num", "grup", "titol"] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];
export type PlaceholderValues = Partial<Record<Placeholder, string>>;

const PH_RE = /\{\{\s*([a-z_]+)\s*\}\}/g;

const MESOS = ["gener", "febrer", "març", "abril", "maig", "juny", "juliol", "agost", "setembre", "octubre", "novembre", "desembre"];

/** "25 de setembre de 2026", "3 d'abril de 2026" (zona horària Europe/Madrid). */
export function formatDataLlargaCa(date: Date, timeZone = "Europe/Madrid"): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "numeric", year: "numeric" }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const mes = MESOS[get("month") - 1];
  const de = /^[aeiouàèéíòóú]/i.test(mes) ? "d'" : "de ";
  return `${get("day")} ${de}${mes} de ${get("year")}`;
}

/** Retorna els marcadors (coneguts) presents al text. */
export function findPlaceholders(text: string): Placeholder[] {
  const out = new Set<Placeholder>();
  for (const m of Array.from(text.matchAll(PH_RE))) {
    if ((PLACEHOLDERS as readonly string[]).includes(m[1])) out.add(m[1] as Placeholder);
  }
  return Array.from(out);
}

function valueFor(key: string, values: PlaceholderValues): string | undefined {
  if (!(PLACEHOLDERS as readonly string[]).includes(key)) return undefined;
  const v = values[key as Placeholder];
  return typeof v === "string" ? v : undefined;
}

/** Substitució en text pla (.txt/.md). */
export function replacePlaceholdersText(text: string, values: PlaceholderValues): string {
  return text.replace(PH_RE, (all, key: string) => valueFor(key, values) ?? all);
}

// ─── XML de Word ─────────────────────────────────────────────────────────────

function xmlDecode(s: string): string {
  return s.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (_m, e: string) => {
    switch (e) {
      case "amp": return "&";
      case "lt": return "<";
      case "gt": return ">";
      case "quot": return '"';
      case "apos": return "'";
      default:
        return String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    }
  });
}

function xmlEncode(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

interface TNode {
  /** posició de l'etiqueta <w:t ...> completa dins l'XML */
  start: number;
  end: number;
  openTag: string;
  text: string;
  newText: string;
}

/** Retorna el tag d'obertura amb xml:space="preserve" (necessari si hi ha espais als extrems). */
function withPreserve(openTag: string): string {
  if (/xml:space=/.test(openTag)) return openTag;
  return openTag.replace(/^<w:t/, '<w:t xml:space="preserve"');
}

/**
 * Substitueix els marcadors en un XML de WordprocessingML. Els marcadors no
 * travessen paràgrafs (</w:p>).
 */
export function replacePlaceholdersWordXml(xml: string, values: PlaceholderValues): string {
  const TOKEN_RE = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<\/w:p>/g;
  const groups: TNode[][] = [[]];
  for (const m of Array.from(xml.matchAll(TOKEN_RE))) {
    if (m[0] === "</w:p>") { groups.push([]); continue; }
    const openTag = m[0].slice(0, m[0].indexOf(">") + 1);
    const text = xmlDecode(m[1]);
    groups[groups.length - 1].push({ start: m.index!, end: m.index! + m[0].length, openTag, text, newText: text });
  }

  let changed = false;
  for (const nodes of groups) {
    if (!nodes.length) continue;
    const full = nodes.map((n) => n.text).join("");
    if (!full.includes("{{")) continue;
    // Índex de node i offset per a cada caràcter del text concatenat
    const owner: number[] = [];
    nodes.forEach((n, i) => { for (let k = 0; k < n.text.length; k++) owner.push(i); });
    const starts: number[] = [];
    let acc = 0;
    for (const n of nodes) { starts.push(acc); acc += n.text.length; }

    // Es construeix el text nou de cada node a partir de talls
    const edits: Array<{ from: number; to: number; value: string }> = [];
    for (const m of Array.from(full.matchAll(PH_RE))) {
      const v = valueFor(m[1], values);
      if (v === undefined) continue;
      edits.push({ from: m.index!, to: m.index! + m[0].length, value: v });
    }
    if (!edits.length) continue;
    changed = true;

    const pieces: string[][] = nodes.map(() => []);
    let pos = 0;
    const emitRange = (from: number, to: number) => {
      for (let c = from; c < to; ) {
        const ni = owner[c];
        const nodeEnd = starts[ni] + nodes[ni].text.length;
        const e = Math.min(to, nodeEnd);
        pieces[ni].push(full.slice(c, e));
        c = e;
      }
    };
    for (const e of edits) {
      emitRange(pos, e.from);
      pieces[owner[e.from]].push(e.value);
      pos = e.to;
    }
    emitRange(pos, full.length);
    nodes.forEach((n, i) => { n.newText = pieces[i].join(""); });
  }
  if (!changed) return xml;

  let out = "";
  let last = 0;
  for (const nodes of groups) {
    for (const n of nodes) {
      if (n.newText === n.text) continue;
      out += xml.slice(last, n.start);
      out += `${withPreserve(n.openTag)}${xmlEncode(n.newText)}</w:t>`;
      last = n.end;
    }
  }
  return out + xml.slice(last);
}

/** Parts d'un .docx on es busquen marcadors */
export function isDocxTextPart(name: string): boolean {
  return /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(name);
}

/**
 * Substitueix marcadors dins un .docx (Buffer). Si `load` es passa, s'usa per
 * obrir el zip (p. ex. amb la protecció anti zip bomb); si no, JSZip directe.
 */
export async function replacePlaceholdersDocx(
  buffer: Buffer,
  values: PlaceholderValues,
  load?: (b: Buffer) => Promise<JSZipType>
): Promise<Buffer> {
  const JSZip = (await import("jszip")).default;
  const zip = load ? await load(buffer) : await JSZip.loadAsync(buffer);
  for (const name of Object.keys(zip.files)) {
    if (!isDocxTextPart(name)) continue;
    const file = zip.file(name);
    if (!file) continue;
    const xml = await file.async("string");
    const next = replacePlaceholdersWordXml(xml, values);
    if (next !== xml) zip.file(name, next);
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

/** Text concatenat de tots els <w:t> d'un .docx (per detectar marcadors). */
export async function docxPlainText(buffer: Buffer, load?: (b: Buffer) => Promise<JSZipType>): Promise<string> {
  const JSZip = (await import("jszip")).default;
  const zip = load ? await load(buffer) : await JSZip.loadAsync(buffer);
  let out = "";
  for (const name of Object.keys(zip.files)) {
    if (!isDocxTextPart(name)) continue;
    const xml = (await zip.file(name)?.async("string")) ?? "";
    out += xml
      .split("</w:p>")
      .map((p) => Array.from(p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)).map((m) => xmlDecode(m[1])).join(""))
      .join("\n");
  }
  return out;
}

export type PlantillaKind = "docx" | "text";

/** Tipus de plantilla segons l'extensió (només .docx, .txt i .md). */
export function plantillaKind(nom: string): PlantillaKind | null {
  const ext = nom.toLowerCase().split(".").pop() ?? "";
  if (ext === "docx") return "docx";
  if (ext === "txt" || ext === "md") return "text";
  return null;
}

/** Nom del fitxer nou: el títol (net) + l'extensió de la plantilla. */
export function nomFitxerNou(plantillaNom: string, titol: string | null | undefined, num?: number | null): string {
  const dot = plantillaNom.lastIndexOf(".");
  const ext = dot > 0 ? plantillaNom.slice(dot) : "";
  const base = dot > 0 ? plantillaNom.slice(0, dot) : plantillaNom;
  const clean = (titol ?? "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 150);
  const stem = clean || base.replace(/\s*\(?plantilla\)?\s*/gi, " ").trim() || "Document";
  return `${num != null ? `${num} - ` : ""}${stem}${ext}`;
}
