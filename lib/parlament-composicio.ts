/**
 * Composició del Parlament (grups parlamentaris i diputats) — part pura.
 *
 * Analitza i normalitza els fitxers d'importació en el format fix v1:
 *
 *  - JSON: { versio: 1, legislatura, font?, generatAt?, grups: [...], diputats: [...] }
 *  - CSV de diputats (codi, nom, cognoms, nom_complet, grup_codi, grup_nom, ...)
 *  - CSV de grups (codi, nom, sigles, color, tipus, grup_pare_codi, ...)
 *
 * Tolerant: claus desconegudes ignorades, codis numèrics, dates ISO o
 * dd/mm/aaaa, CSV amb ',' o ';' (autodetecció), amb o sense BOM i capçaleres
 * insensibles a majúscules, accents, espais i camelCase. Mai llança: retorna
 * { grups, diputats, errors, avisos } perquè la UI en pugui fer la previsualització.
 *
 * Sense dependències de BD (s'importa des del client per a les plantilles). La
 * part que escriu a la BD és a lib/parlament-composicio-server.ts.
 */

import { z } from "zod";

// ─── Tipus ────────────────────────────────────────────────────────────────────

export const GRUP_TIPUS = ["GRUP", "MIXT", "SUBGRUP"] as const;
export type GrupTipus = (typeof GRUP_TIPUS)[number];

export const GRUP_TIPUS_LABELS: Record<GrupTipus, string> = {
  GRUP: "Grup parlamentari",
  MIXT: "Grup Mixt",
  SUBGRUP: "Subgrup",
};

export const CIRCUMSCRIPCIONS = ["Barcelona", "Girona", "Lleida", "Tarragona"] as const;

export const XARXES = ["x", "instagram", "facebook", "tiktok", "youtube", "linkedin"] as const;
export type XarxaKey = (typeof XARXES)[number];

export interface CarrecGrup {
  carrec: string;
  diputatCodi?: string | null;
  nom?: string | null;
}

export interface CarrecDiputat {
  organ?: string | null;
  carrec: string;
  desde?: string | null;
  fins?: string | null;
}

export interface GrupImport {
  codi: string;
  nom: string;
  sigles: string | null;
  color: string | null;
  tipus: GrupTipus;
  grupPareCodi: string | null;
  nDiputats: number | null;
  carrecs: CarrecGrup[] | null;
  url: string | null;
  /** aaaa-mm-dd */
  dataConstitucio: string | null;
}

export interface DiputatImport {
  codi: string;
  nom: string | null;
  cognoms: string | null;
  nomComplet: string;
  grupCodi: string | null;
  circumscripcio: string | null;
  partit: string | null;
  carrecGrup: string | null;
  carrecs: CarrecDiputat[] | null;
  /** aaaa-mm-dd */
  dataAlta: string | null;
  /** aaaa-mm-dd; si té valor, el diputat és inactiu */
  dataBaixa: string | null;
  actiu: boolean;
  email: string | null;
  web: string | null;
  xarxes: Partial<Record<XarxaKey, string>> | null;
  foto: string | null;
  biografia: string | null;
  url: string | null;
}

export type FormatComposicio = "json" | "csv-diputats" | "csv-grups";

export interface ResultatComposicio {
  /** Formats dels fitxers analitzats (un per fitxer) */
  formats: FormatComposicio[];
  /** Legislatura normalitzada ("15"), si el fitxer la porta */
  legislatura: string | null;
  font: string | null;
  grups: GrupImport[];
  diputats: DiputatImport[];
  /** Files descartades o fitxer il·legible */
  errors: string[];
  /** Dades corregides o ignorades (la fila s'importa igualment) */
  avisos: string[];
}

export const MAX_FITXER_BYTES = 5 * 1024 * 1024;
export const MAX_GRUPS = 500;
export const MAX_DIPUTATS = 5000;

const MAX_TEXT = 500;
const MAX_BIO = 20_000;

// ─── Utilitats ────────────────────────────────────────────────────────────────

/** Treu accents i passa a minúscules ("Circumscripció" → "circumscripcio"). */
export function senseAccents(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/·/g, "").toLowerCase();
}

function text(v: unknown, max = MAX_TEXT): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") return null;
  const t = String(v).replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

function textLlarg(v: unknown): string | null {
  if (typeof v !== "string") return text(v, MAX_BIO);
  const t = v.replace(/\r\n?/g, "\n").trim();
  return t ? t.slice(0, MAX_BIO) : null;
}

/** Codi extern: string o número → string sense espais; "1602.0" → "1602". */
export function normalitzaCodi(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  const t = text(v, 64);
  if (!t) return null;
  return /^\d+\.0+$/.test(t) ? t.replace(/\.0+$/, "") : t;
}

const ROMANS: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };

/** Legislatura en xifres aràbigues: 15, "15", "XV", "XV legislatura" → "15". */
export function normalitzaLegislatura(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v) && v > 0) return String(Math.trunc(v));
  const t = text(v, 40);
  if (!t) return null;
  const num = t.match(/\d+/);
  if (num) return String(parseInt(num[0], 10));
  const rom = t.toUpperCase().match(/\b[IVXLC]+\b/);
  if (rom) {
    let total = 0;
    const s = rom[0];
    for (let i = 0; i < s.length; i++) {
      const a = ROMANS[s[i]];
      const b = ROMANS[s[i + 1]] ?? 0;
      total += a < b ? -a : a;
    }
    if (total > 0) return String(total);
  }
  return null;
}

/** Legislatura en xifres romanes per mostrar ("15" → "XV"). */
export function legislaturaRomana(v: string | null | undefined): string {
  const n = v ? parseInt(v, 10) : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > 399) return v ?? "";
  const taula: Array<[number, string]> = [[100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let r = "";
  let x = n;
  for (const [val, sim] of taula) while (x >= val) { r += sim; x -= val; }
  return r;
}

function dataValida(a: number, m: number, d: number): boolean {
  if (a < 1800 || a > 2200 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(a, m, 0)).getUTCDate();
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Normalitza una data a "aaaa-mm-dd". Accepta ISO ("2024-06-10",
 * "2024-06-10T12:00:00Z") i dd/mm/aaaa (també amb '-' o '.', i any de 2 xifres).
 * Retorna null si és buida i `false` si no s'entén.
 */
export function normalitzaData(v: unknown): string | null | false {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? false : v.toISOString().slice(0, 10);
  const t = text(v, 40);
  if (!t) return null;
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (m) {
    const [a, mes, d] = [+m[1], +m[2], +m[3]];
    return dataValida(a, mes, d) ? `${a}-${pad(mes)}-${pad(d)}` : false;
  }
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:\s.*)?$/);
  if (m) {
    let a = +m[3];
    if (m[3].length === 2) a += a > 70 ? 1900 : 2000;
    const [d, mes] = [+m[1], +m[2]];
    return dataValida(a, mes, d) ? `${a}-${pad(mes)}-${pad(d)}` : false;
  }
  return false;
}

/** Color hexadecimal "#rrggbb" (accepta "1e3a8a", "#abc"); null si no és vàlid. */
export function normalitzaColor(v: unknown): string | null {
  const t = text(v, 16);
  if (!t) return null;
  const m = t.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

function normalitzaTipus(v: unknown): GrupTipus | null {
  const t = text(v, 40);
  if (!t) return null;
  const k = senseAccents(t).replace(/[^a-z]/g, "");
  if (k === "grup" || k === "grupparlamentari" || k === "gp") return "GRUP";
  if (k === "mixt" || k === "grupmixt") return "MIXT";
  if (k === "subgrup" || k === "subgrupparlamentari") return "SUBGRUP";
  return null;
}

/** Circumscripció amb la grafia canònica si és una de les quatre. */
function normalitzaCircumscripcio(v: unknown): string | null {
  const t = text(v, 80);
  if (!t) return null;
  const k = senseAccents(t);
  return CIRCUMSCRIPCIONS.find((c) => senseAccents(c) === k) ?? t;
}

function normalitzaUrl(v: unknown): string | null {
  const t = text(v, 1000);
  if (!t) return null;
  if (/^https?:\/\//i.test(t)) return t;
  if (/^www\./i.test(t)) return `https://${t}`;
  return t;
}

function normalitzaInt(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.max(0, Math.trunc(v));
  const t = text(v, 20);
  if (!t || !/^\d+$/.test(t)) return null;
  return parseInt(t, 10);
}

/** Àlies de les xarxes socials. */
function clauXarxa(k: string): XarxaKey | null {
  const n = senseAccents(k).replace(/[^a-z]/g, "");
  if (n === "x" || n === "twitter") return "x";
  if (n === "instagram" || n === "ig") return "instagram";
  if (n === "facebook" || n === "fb") return "facebook";
  if (n === "tiktok") return "tiktok";
  if (n === "youtube" || n === "yt") return "youtube";
  if (n === "linkedin") return "linkedin";
  return null;
}

function normalitzaXarxes(v: unknown): Partial<Record<XarxaKey, string>> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Partial<Record<XarxaKey, string>> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    const key = clauXarxa(k);
    const t = text(val, 1000);
    if (key && t) out[key] = t;
  }
  return Object.keys(out).length ? out : null;
}

// ─── Esquemes JSON v1 (zod) ──────────────────────────────────────────────────

/** Qualsevol valor escalar (o null) → es normalitza després. */
const escalar = z.union([z.string(), z.number(), z.boolean(), z.null()]).optional();

const carrecGrupSchema = z.object({
  carrec: escalar,
  diputatCodi: escalar,
  nom: escalar,
});

const carrecDiputatSchema = z.object({
  organ: escalar,
  carrec: escalar,
  desde: escalar,
  fins: escalar,
});

export const grupJsonSchema = z.object({
  codi: escalar,
  nom: escalar,
  sigles: escalar,
  color: escalar,
  tipus: escalar,
  grupPareCodi: escalar,
  nDiputats: escalar,
  carrecs: z.array(z.unknown()).nullish(),
  url: escalar,
  dataConstitucio: escalar,
});

export const diputatJsonSchema = z.object({
  codi: escalar,
  nom: escalar,
  cognoms: escalar,
  nomComplet: escalar,
  grupCodi: escalar,
  circumscripcio: escalar,
  partit: escalar,
  carrecGrup: escalar,
  carrecs: z.array(z.unknown()).nullish(),
  dataAlta: escalar,
  dataBaixa: escalar,
  email: escalar,
  web: escalar,
  xarxes: z.record(z.string(), z.unknown()).nullish(),
  foto: escalar,
  biografia: escalar,
  url: escalar,
});

export const composicioJsonSchema = z.object({
  versio: escalar,
  legislatura: escalar,
  font: escalar,
  generatAt: escalar,
  grups: z.array(z.unknown()).nullish(),
  diputats: z.array(z.unknown()).nullish(),
});

// ─── Normalització d'un grup / diputat (comuna a JSON i CSV) ─────────────────

interface Ctx {
  errors: string[];
  avisos: string[];
}

function dataCamp(v: unknown, etiqueta: string, ctx: Ctx): string | null {
  const d = normalitzaData(v);
  if (d === false) {
    ctx.avisos.push(`${etiqueta}: data no reconeguda («${String(v).slice(0, 40)}»), s'ignora`);
    return null;
  }
  return d;
}

function normalitzaGrup(raw: z.infer<typeof grupJsonSchema>, ref: string, ctx: Ctx): GrupImport | null {
  const codi = normalitzaCodi(raw.codi);
  const nom = text(raw.nom);
  if (!codi) {
    ctx.errors.push(`${ref}: falta el codi; es descarta`);
    return null;
  }
  if (!nom) {
    ctx.errors.push(`${ref} (codi ${codi}): falta el nom; es descarta`);
    return null;
  }
  const et = `Grup ${codi}`;
  let color: string | null = null;
  if (text(raw.color)) {
    color = normalitzaColor(raw.color);
    if (!color) ctx.avisos.push(`${et}: color no vàlid («${text(raw.color)}»), s'ignora`);
  }
  let tipus: GrupTipus = "GRUP";
  if (text(raw.tipus)) {
    const t = normalitzaTipus(raw.tipus);
    if (t) tipus = t;
    else ctx.avisos.push(`${et}: tipus desconegut («${text(raw.tipus)}»), es desa com a GRUP`);
  }
  const grupPareCodi = normalitzaCodi(raw.grupPareCodi);
  if (grupPareCodi && tipus === "GRUP") tipus = "SUBGRUP";
  const carrecs = (raw.carrecs ?? [])
    .map((c) => carrecGrupSchema.safeParse(c))
    .filter((r) => r.success)
    .flatMap((r): CarrecGrup[] => {
      const carrec = text(r.data.carrec);
      return carrec ? [{ carrec, diputatCodi: normalitzaCodi(r.data.diputatCodi), nom: text(r.data.nom) }] : [];
    });
  return {
    codi,
    nom,
    sigles: text(raw.sigles, 40),
    color,
    tipus,
    grupPareCodi: grupPareCodi && grupPareCodi !== codi ? grupPareCodi : null,
    nDiputats: normalitzaInt(raw.nDiputats),
    carrecs: carrecs.length ? carrecs : null,
    url: normalitzaUrl(raw.url),
    dataConstitucio: dataCamp(raw.dataConstitucio, `${et}, data de constitució`, ctx),
  };
}

function normalitzaDiputat(raw: z.infer<typeof diputatJsonSchema>, ref: string, ctx: Ctx): DiputatImport | null {
  const codi = normalitzaCodi(raw.codi);
  if (!codi) {
    ctx.errors.push(`${ref}: falta el codi; es descarta`);
    return null;
  }
  const nom = text(raw.nom, 200);
  const cognoms = text(raw.cognoms, 200);
  const nomComplet = text(raw.nomComplet, 300) ?? ([nom, cognoms].filter(Boolean).join(" ") || null);
  if (!nomComplet) {
    ctx.errors.push(`${ref} (codi ${codi}): falta el nom; es descarta`);
    return null;
  }
  const et = `Diputat ${codi} (${nomComplet})`;
  const carrecs = (raw.carrecs ?? [])
    .map((c) => carrecDiputatSchema.safeParse(c))
    .filter((r) => r.success)
    .map((r) => {
      const desde = normalitzaData(r.data.desde);
      const fins = normalitzaData(r.data.fins);
      return {
        organ: text(r.data.organ),
        carrec: text(r.data.carrec) ?? "",
        desde: desde || null,
        fins: fins || null,
      };
    })
    .filter((c) => c.carrec || c.organ)
    .map((c) => ({ ...c, carrec: c.carrec || "Membre" }));
  const dataBaixa = dataCamp(raw.dataBaixa, `${et}, data de baixa`, ctx);
  const email = text(raw.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ctx.avisos.push(`${et}: correu electrònic sospitós («${email}»)`);
  return {
    codi,
    nom,
    cognoms,
    nomComplet,
    grupCodi: normalitzaCodi(raw.grupCodi),
    circumscripcio: normalitzaCircumscripcio(raw.circumscripcio),
    partit: text(raw.partit, 200),
    carrecGrup: text(raw.carrecGrup, 200),
    carrecs: carrecs.length ? carrecs : null,
    dataAlta: dataCamp(raw.dataAlta, `${et}, data d'alta`, ctx),
    dataBaixa,
    actiu: !dataBaixa,
    email,
    web: normalitzaUrl(raw.web),
    xarxes: normalitzaXarxes(raw.xarxes),
    foto: normalitzaUrl(raw.foto),
    biografia: textLlarg(raw.biografia),
    url: normalitzaUrl(raw.url),
  };
}

function buit(): ResultatComposicio {
  return { formats: [], legislatura: null, font: null, grups: [], diputats: [], errors: [], avisos: [] };
}

/** Afegeix sense duplicar codis (l'últim guanya, amb avís). */
function afegeix<T extends { codi: string }>(llista: T[], item: T, etiqueta: string, avisos: string[]) {
  const i = llista.findIndex((x) => x.codi === item.codi);
  if (i >= 0) {
    avisos.push(`${etiqueta} ${item.codi} repetit: es fa servir l'última aparició`);
    llista[i] = item;
  } else {
    llista.push(item);
  }
}

// ─── JSON ────────────────────────────────────────────────────────────────────

export function parseComposicioJson(input: string | unknown): ResultatComposicio {
  const res = buit();
  res.formats.push("json");
  let data: unknown = input;
  if (typeof input === "string") {
    try {
      data = JSON.parse(input.replace(/^﻿/, ""));
    } catch (e) {
      res.errors.push(`JSON no vàlid: ${e instanceof Error ? e.message : "error de sintaxi"}`);
      return res;
    }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    res.errors.push("El JSON ha de ser un objecte amb «grups» i «diputats» (format v1)");
    return res;
  }
  const top = composicioJsonSchema.safeParse(data);
  if (!top.success) {
    const camp = top.error.issues[0]?.path.join(".") || "arrel";
    res.errors.push(`Estructura del JSON no vàlida (camp «${camp}»): «grups» i «diputats» han de ser llistes`);
    return res;
  }
  const t = top.data;
  if (t.versio !== undefined && t.versio !== null && String(t.versio) !== "1") {
    res.avisos.push(`Versió del format «${t.versio}» no reconeguda: s'interpreta com a versió 1`);
  }
  if (!t.grups && !t.diputats) {
    res.errors.push("El JSON no té ni «grups» ni «diputats»");
    return res;
  }
  res.legislatura = normalitzaLegislatura(t.legislatura);
  if (t.legislatura !== undefined && t.legislatura !== null && !res.legislatura) {
    res.avisos.push(`Legislatura no reconeguda («${t.legislatura}»)`);
  }
  res.font = text(t.font, 200);

  const grups = t.grups ?? [];
  const diputats = t.diputats ?? [];
  if (grups.length > MAX_GRUPS) res.errors.push(`Massa grups (${grups.length}); se n'importen els primers ${MAX_GRUPS}`);
  if (diputats.length > MAX_DIPUTATS) res.errors.push(`Massa diputats (${diputats.length}); se n'importen els primers ${MAX_DIPUTATS}`);

  grups.slice(0, MAX_GRUPS).forEach((g, i) => {
    const p = grupJsonSchema.safeParse(g);
    if (!p.success) {
      res.errors.push(`Grup núm. ${i + 1}: no és un objecte vàlid (${p.error.issues[0]?.path.join(".") || "format"}); es descarta`);
      return;
    }
    const n = normalitzaGrup(p.data, `Grup núm. ${i + 1}`, res);
    if (n) afegeix(res.grups, n, "Grup", res.avisos);
  });
  diputats.slice(0, MAX_DIPUTATS).forEach((d, i) => {
    const p = diputatJsonSchema.safeParse(d);
    if (!p.success) {
      res.errors.push(`Diputat núm. ${i + 1}: no és un objecte vàlid (${p.error.issues[0]?.path.join(".") || "format"}); es descarta`);
      return;
    }
    const n = normalitzaDiputat(p.data, `Diputat núm. ${i + 1}`, res);
    if (n) afegeix(res.diputats, n, "Diputat", res.avisos);
  });
  return validaReferencies(res);
}

// ─── CSV ─────────────────────────────────────────────────────────────────────

/** Separador més probable a la primera línia (fora de cometes): ';', ',' o tabulador. */
export function detectaSeparador(text: string): string {
  const primera: string[] = [];
  let dinsCometes = false;
  for (const ch of text) {
    if (ch === '"') dinsCometes = !dinsCometes;
    else if (!dinsCometes && (ch === "\n" || ch === "\r")) break;
    primera.push(ch);
  }
  const linia = primera.join("");
  const fora = linia.replace(/"[^"]*"/g, "");
  const compte = (c: string) => fora.split(c).length - 1;
  const candidats: Array<[string, number]> = [[";", compte(";")], [",", compte(",")], ["\t", compte("\t")]];
  candidats.sort((a, b) => b[1] - a[1]);
  return candidats[0][1] > 0 ? candidats[0][0] : ",";
}

/**
 * Parser CSV (RFC 4180 tolerant): camps entre cometes amb separadors, salts de
 * línia i cometes dobles ("") a dins; CRLF/LF; BOM; línies buides ignorades.
 */
export function parseCsv(input: string, separador?: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const sep = separador ?? detectaSeparador(text);
  const files: string[][] = [];
  let fila: string[] = [];
  let camp = "";
  let cometes = false;
  let i = 0;
  const tancaFila = () => {
    fila.push(camp);
    camp = "";
    if (fila.some((c) => c.trim() !== "")) files.push(fila);
    fila = [];
  };
  while (i < text.length) {
    const ch = text[i];
    if (cometes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          camp += '"';
          i += 2;
          continue;
        }
        cometes = false;
        i++;
        continue;
      }
      camp += ch;
      i++;
      continue;
    }
    if (ch === '"' && camp.trim() === "") {
      cometes = true;
      camp = "";
      i++;
      continue;
    }
    if (ch === sep) {
      fila.push(camp);
      camp = "";
      i++;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      tancaFila();
      i += ch === "\r" && text[i + 1] === "\n" ? 2 : 1;
      continue;
    }
    camp += ch;
    i++;
  }
  if (camp !== "" || fila.length) tancaFila();
  return files;
}

/** "Nom complet" / "nomComplet" / "NOM_COMPLET" / "Circumscripció" → "nom_complet", "circumscripcio". */
export function normalitzaCapcalera(h: string): string {
  const camel = h.trim().replace(/^﻿/, "").replace(/([a-z])([A-Z])/g, "$1_$2");
  return senseAccents(camel)
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Àlies de capçaleres → clau canònica del format. */
const ALIES_CAPCALERES: Record<string, string> = {
  id: "codi",
  p_codi: "codi",
  codi_diputat: "codi",
  codi_grup: "grup_codi",
  grup_parlamentari_codi: "grup_codi",
  nomcomplet: "nom_complet",
  nom_i_cognoms: "nom_complet",
  grup: "grup_nom",
  grup_parlamentari: "grup_nom",
  nom_grup: "grup_nom",
  sigles_grup: "grup_sigles",
  circumscripcio_electoral: "circumscripcio",
  candidatura: "partit",
  carrec: "carrec_grup",
  alta: "data_alta",
  baixa: "data_baixa",
  correu: "email",
  correu_electronic: "email",
  e_mail: "email",
  twitter: "x",
  pare: "grup_pare_codi",
  grup_pare: "grup_pare_codi",
  n_diputat: "n_diputats",
  num_diputats: "n_diputats",
  diputats: "n_diputats",
  constitucio: "data_constitucio",
  imatge: "foto",
  fotografia: "foto",
  biografia: "biografia",
  bio: "biografia",
};

function capcaleraCanonica(h: string): string {
  const n = normalitzaCapcalera(h);
  return ALIES_CAPCALERES[n] ?? n;
}

export function parseComposicioCsv(input: string): ResultatComposicio {
  const res = buit();
  const files = parseCsv(input);
  if (files.length === 0) {
    res.formats.push("csv-diputats");
    res.errors.push("El CSV és buit");
    return res;
  }
  const capcaleres = files[0].map(capcaleraCanonica);
  const esDiputats = capcaleres.includes("grup_codi") || capcaleres.includes("nom_complet");
  res.formats.push(esDiputats ? "csv-diputats" : "csv-grups");
  if (!capcaleres.includes("codi")) {
    res.errors.push("El CSV no té la columna «codi» a la primera fila (capçaleres)");
    return res;
  }
  const conegudes = new Set(
    esDiputats
      ? ["codi", "nom", "cognoms", "nom_complet", "grup_codi", "grup_nom", "grup_sigles", "circumscripcio", "partit", "carrec_grup", "data_alta", "data_baixa", "email", "web", ...XARXES, "foto", "url", "biografia", "legislatura"]
      : ["codi", "nom", "sigles", "color", "tipus", "grup_pare_codi", "n_diputats", "url", "data_constitucio", "legislatura"]
  );
  const ignorades = files[0].filter((_, i) => capcaleres[i] && !conegudes.has(capcaleres[i]));
  if (ignorades.length) res.avisos.push(`Columnes desconegudes ignorades: ${ignorades.map((c) => c.trim()).join(", ")}`);

  const dades = files.slice(1);
  const max = esDiputats ? MAX_DIPUTATS : MAX_GRUPS;
  if (dades.length > max) res.errors.push(`Massa files (${dades.length}); se n'importen les primeres ${max}`);

  const legislatures = new Set<string>();
  dades.slice(0, max).forEach((cells, idx) => {
    const fila = idx + 2;
    const row: Record<string, string> = {};
    capcaleres.forEach((c, i) => {
      if (c && cells[i] !== undefined && row[c] === undefined) row[c] = cells[i];
    });
    if (cells.length > capcaleres.length && cells.slice(capcaleres.length).some((c) => c.trim())) {
      res.avisos.push(`Fila ${fila}: té més columnes que capçaleres; les sobrants s'ignoren`);
    }
    const leg = normalitzaLegislatura(row.legislatura);
    if (leg) legislatures.add(leg);

    if (esDiputats) {
      const xarxes: Record<string, string> = {};
      for (const k of XARXES) if (row[k]?.trim()) xarxes[k] = row[k];
      const d = normalitzaDiputat(
        {
          codi: row.codi,
          nom: row.nom,
          cognoms: row.cognoms,
          nomComplet: row.nom_complet,
          grupCodi: row.grup_codi,
          circumscripcio: row.circumscripcio,
          partit: row.partit,
          carrecGrup: row.carrec_grup,
          dataAlta: row.data_alta,
          dataBaixa: row.data_baixa,
          email: row.email,
          web: row.web,
          xarxes,
          foto: row.foto,
          biografia: row.biografia,
          url: row.url,
        },
        `Fila ${fila}`,
        res
      );
      if (!d) return;
      // Grup implícit: grup_nom sense grup_codi, o grup_codi que no surt a cap altre fitxer
      const grupNom = text(row.grup_nom);
      if (grupNom) {
        if (!d.grupCodi) d.grupCodi = `nom:${senseAccents(grupNom).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`.slice(0, 64);
        if (!res.grups.some((g) => g.codi === d.grupCodi)) {
          res.grups.push({
            codi: d.grupCodi,
            nom: grupNom,
            sigles: text(row.grup_sigles, 40),
            color: null,
            tipus: "GRUP",
            grupPareCodi: null,
            nDiputats: null,
            carrecs: null,
            url: null,
            dataConstitucio: null,
          });
        }
      }
      afegeix(res.diputats, d, "Diputat", res.avisos);
    } else {
      const g = normalitzaGrup(
        {
          codi: row.codi,
          nom: row.nom,
          sigles: row.sigles,
          color: row.color,
          tipus: row.tipus,
          grupPareCodi: row.grup_pare_codi,
          nDiputats: row.n_diputats,
          url: row.url,
          dataConstitucio: row.data_constitucio,
        },
        `Fila ${fila}`,
        res
      );
      if (g) afegeix(res.grups, g, "Grup", res.avisos);
    }
  });
  if (legislatures.size === 1) res.legislatura = Array.from(legislatures)[0];
  else if (legislatures.size > 1) res.errors.push(`El CSV barreja legislatures (${Array.from(legislatures).join(", ")}); importa'n una per fitxer`);

  // Els grups implícits creats a partir de grup_nom: avís informatiu
  if (esDiputats && res.grups.length) {
    res.avisos.push(`Grups deduïts de les columnes grup_codi/grup_nom: ${res.grups.map((g) => g.sigles || g.nom).join(", ")}`);
  }
  return validaReferencies(res);
}

// ─── Entrada genèrica i combinació de fitxers ────────────────────────────────

/** Analitza un text (JSON o CSV, autodetecció). */
export function parseComposicio(input: string, nomFitxer?: string): ResultatComposicio {
  const t = input.replace(/^﻿/, "").trimStart();
  const ext = nomFitxer?.toLowerCase().split(".").pop();
  if (ext === "json" || t.startsWith("{") || t.startsWith("[")) return parseComposicioJson(t);
  return parseComposicioCsv(input);
}

/**
 * Combina diversos fitxers (p. ex. grups.csv + diputats.csv): els grups
 * explícits passen per davant dels deduïts de les columnes dels diputats.
 */
export function combinaComposicio(resultats: ResultatComposicio[]): ResultatComposicio {
  if (resultats.length === 1) return resultats[0];
  const out = buit();
  const ordenats = [...resultats].sort((a, b) => Number(b.formats.includes("csv-grups") || b.formats.includes("json")) - Number(a.formats.includes("csv-grups") || a.formats.includes("json")));
  const legs = new Set(resultats.map((r) => r.legislatura).filter((l): l is string => !!l));
  if (legs.size > 1) out.errors.push(`Els fitxers són de legislatures diferents (${Array.from(legs).join(", ")})`);
  out.legislatura = legs.size === 1 ? Array.from(legs)[0] : null;
  for (const r of ordenats) {
    out.formats.push(...r.formats);
    out.font = out.font ?? r.font;
    out.errors.push(...r.errors);
    // Els avisos de referències i recomptes es tornen a calcular sobre el conjunt
    out.avisos.push(...r.avisos.filter((a) => !a.includes("no és a la llista de grups") && !/^\d+ diputats? sense grup$/.test(a) && !a.includes("no és al fitxer")));
    for (const g of r.grups) {
      const existent = out.grups.find((x) => x.codi === g.codi);
      if (!existent) out.grups.push(g);
      else Object.assign(existent, Object.fromEntries(Object.entries(g).filter(([k, v]) => v !== null && existent[k as keyof GrupImport] === null)));
    }
    for (const d of r.diputats) afegeix(out.diputats, d, "Diputat", out.avisos);
  }
  validaReferencies(out);
  out.avisos = Array.from(new Set(out.avisos));
  return out;
}

/** Avisos de referències: grups pare i grups dels diputats que no surten al fitxer. */
function validaReferencies(res: ResultatComposicio): ResultatComposicio {
  const codis = new Set(res.grups.map((g) => g.codi));
  for (const g of res.grups) {
    if (g.grupPareCodi && !codis.has(g.grupPareCodi)) {
      res.avisos.push(`Grup ${g.codi}: el grup pare ${g.grupPareCodi} no és al fitxer; es buscarà entre els ja importats`);
    }
  }
  if (res.grups.length > 0) {
    const sense = new Map<string, number>();
    for (const d of res.diputats) {
      if (d.grupCodi && !codis.has(d.grupCodi)) sense.set(d.grupCodi, (sense.get(d.grupCodi) ?? 0) + 1);
    }
    for (const [codi, n] of Array.from(sense)) {
      res.avisos.push(`Grup ${codi} (${n} diputat${n === 1 ? "" : "s"}) no és a la llista de grups del fitxer; es buscarà entre els ja importats`);
    }
  }
  const senseGrup = res.diputats.filter((d) => !d.grupCodi).length;
  if (senseGrup) res.avisos.push(`${senseGrup} diputat${senseGrup === 1 ? "" : "s"} sense grup`);
  if (res.grups.length === 0 && res.diputats.length === 0 && res.errors.length === 0) {
    res.errors.push("El fitxer no conté cap grup ni cap diputat");
  }
  return res;
}

// ─── Grup propi ──────────────────────────────────────────────────────────────

function nomGrupBase(s: string): string {
  return senseAccents(s)
    .replace(/^grup parlamentari\s+(de\s+|d['’]\s*|del\s+|dels\s+|de la\s+)?/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Cert si el grup coincideix amb el «grup propi» configurat a l'espai (per nom o sigles). */
export function esGrupPropi(grup: { nom: string; sigles?: string | null }, grupPropi: string | null | undefined): boolean {
  if (!grupPropi?.trim()) return false;
  const gp = nomGrupBase(grupPropi);
  if (!gp) return false;
  const nom = nomGrupBase(grup.nom);
  const sigles = grup.sigles ? nomGrupBase(grup.sigles) : "";
  if (nom === gp || (sigles && sigles === gp)) return true;
  // «Grup Parlamentari d'Aliança Catalana (AC)» configurat amb sigles entre parèntesis
  const parentesi = grupPropi.match(/\(([^)]+)\)/);
  if (parentesi && sigles && nomGrupBase(parentesi[1]) === sigles) return true;
  return gp.length >= 6 && (nom.includes(gp) || gp.includes(nom)) && Math.min(nom.length, gp.length) >= 6;
}

// ─── Plantilles (descàrrega des del client) ──────────────────────────────────

export function exempleJson(legislatura: string | null = "15"): string {
  const ex = {
    versio: 1,
    legislatura: legislatura ? Number(legislatura) || legislatura : 15,
    font: "parlament.cat",
    generatAt: new Date().toISOString(),
    grups: [
      {
        codi: "31",
        nom: "Grup Parlamentari d'Exemple",
        sigles: "EX",
        color: "#1e3a8a",
        tipus: "GRUP",
        grupPareCodi: null,
        nDiputats: 2,
        carrecs: [{ carrec: "Portaveu", diputatCodi: "1602", nom: "Anna Exemple Model" }],
        url: "https://www.parlament.cat/web/composicio/grups-parlamentaris/index.html",
        dataConstitucio: "2024-06-10",
      },
    ],
    diputats: [
      {
        codi: "1602",
        nom: "Anna",
        cognoms: "Exemple Model",
        nomComplet: "Anna Exemple Model",
        grupCodi: "31",
        circumscripcio: "Girona",
        partit: "Partit d'Exemple",
        carrecGrup: "Portaveu",
        carrecs: [{ organ: "Comissió d'Exemple", carrec: "Membre", desde: "2024-07-01", fins: null }],
        dataAlta: "2024-06-10",
        dataBaixa: null,
        email: "anna.exemple@parlament.cat",
        web: null,
        xarxes: { x: "https://x.com/exemple" },
        foto: null,
        biografia: null,
        url: "https://www.parlament.cat/web/composicio/diputats-fitxa/index.html?p_codi=1602",
      },
    ],
  };
  return JSON.stringify(ex, null, 2) + "\n";
}

const CAPCALERES_DIPUTATS = ["codi", "nom", "cognoms", "nom_complet", "grup_codi", "grup_nom", "grup_sigles", "circumscripcio", "partit", "carrec_grup", "data_alta", "data_baixa", "email", "web", "x", "instagram", "facebook", "tiktok", "youtube", "linkedin", "foto", "url"];
const CAPCALERES_GRUPS = ["codi", "nom", "sigles", "color", "tipus", "grup_pare_codi", "n_diputats", "url", "data_constitucio"];

function csvCamp(v: string): string {
  return /[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function csvLinia(cells: string[]): string {
  return cells.map(csvCamp).join(";");
}

export function plantillaDiputatsCsv(): string {
  return [
    csvLinia(CAPCALERES_DIPUTATS),
    csvLinia(["1602", "Anna", "Exemple Model", "Anna Exemple Model", "31", "Grup Parlamentari d'Exemple", "EX", "Girona", "Partit d'Exemple", "Portaveu", "10/06/2024", "", "anna.exemple@parlament.cat", "", "https://x.com/exemple", "", "", "", "", "", "", "https://www.parlament.cat/web/composicio/diputats-fitxa/index.html?p_codi=1602"]),
  ].join("\r\n") + "\r\n";
}

export function plantillaGrupsCsv(): string {
  return [
    csvLinia(CAPCALERES_GRUPS),
    csvLinia(["31", "Grup Parlamentari d'Exemple", "EX", "#1e3a8a", "GRUP", "", "2", "", "10/06/2024"]),
  ].join("\r\n") + "\r\n";
}
