/**
 * Programa electoral — representació intermèdia (IR) dels documents.
 *
 * Els constructors (index.ts) generen una llista de blocs `DocBloc[]` i els
 * renderitzadors (render-markdown / render-html / render-docx) la converteixen
 * al format final. El text de l'usuari viatja SEMPRE com a markdown (mai HTML):
 * cada renderitzador és responsable d'escapar-lo.
 */

import { NOM_PARTIT_DEFECTE, PUNT_ESTAT_LABEL, type ElementEstatT, type PuntEstatT } from "../constants";
import { TIPUS_CATALEG, getPath, type TipusElementT } from "../tipus";

export type Tone = "neutral" | "info" | "success" | "warn" | "danger" | "brand";

export interface Cell {
  /** Markdown inline */
  text: string;
  tone?: Tone;
  bold?: boolean;
  muted?: boolean;
}
export type CellV = string | Cell;

export interface CoverBloc {
  t: "cover";
  partit: string;
  kicker?: string;
  titol: string;
  subtitol?: string | null;
  lema?: string | null;
  meta: { k: string; v: string }[];
  banner?: { tone: Tone; text: string } | null;
  generat: string;
}

export type DocBloc =
  | { t: "heading"; level: 1 | 2 | 3 | 4; text: string; anchor?: string; breakBefore?: boolean; kicker?: string; color?: string | null; badge?: Cell }
  /** Markdown de bloc (paràgrafs, llistes, taules...). `shift` desplaça els nivells de títol. */
  | { t: "paragraph"; md: string; shift?: number; style?: "lead" | "quote" | "small" | "muted" }
  | { t: "list"; items: string[]; ordered?: boolean }
  | { t: "table"; headers: string[]; rows: CellV[][]; widths?: number[] }
  | { t: "callout"; tone: Tone; title?: string; md: string }
  | { t: "kv"; items: { k: string; v: CellV }[] }
  | { t: "stats"; items: { label: string; value: string; hint?: string }[] }
  | { t: "card"; title: string; kicker?: string; badge?: Cell; blocs: DocBloc[] }
  | { t: "pageBreak" }
  | CoverBloc
  | { t: "toc"; titol: string; entries: { level: 1 | 2; text: string; anchor?: string }[] };

export interface DocModel {
  /** Títol del document (metadades / <title>) */
  titol: string;
  /** Nom del partit (peu i portada) */
  partit: string;
  blocs: DocBloc[];
  /** Si no és null: marca d'aigua / bàner d'esborrany */
  esborrany?: string | null;
  /** Document intern (es marca a la capçalera) */
  intern?: boolean;
  /** Línia addicional al peu (p.ex. "Aprovat pel cap de llista el …") */
  peu?: string | null;
  /** El DOCX inclou una taula de continguts real (camp TOC de Word) */
  ambToc?: boolean;
  /** Data i hora de generació (text) */
  generat: string;
}

// ─── Utilitats ───────────────────────────────────────────────────────────────

export function nomPartit(): string {
  return process.env.CLIO_PARTIT_NOM?.trim() || NOM_PARTIT_DEFECTE;
}

/** dd/mm/aaaa (zona Europe/Madrid). */
export function fmtData(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const dt = typeof d === "string" ? new Date(d) : d;
  if (isNaN(dt.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("ca-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric" }).format(dt);
  } catch {
    const p = (n: number) => String(n).padStart(2, "0");
    return `${p(dt.getDate())}/${p(dt.getMonth() + 1)}/${dt.getFullYear()}`;
  }
}

export function fmtDataHora(d: Date): string {
  try {
    return new Intl.DateTimeFormat("ca-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
  } catch {
    return d.toISOString().slice(0, 16).replace("T", " ");
  }
}

/** Escapa caràcters de markdown inline en un text pla (títols d'elements, noms...). */
export function escMd(s: string | null | undefined): string {
  if (!s) return "";
  return String(s).replace(/([\\`*_[\]#|<>])/g, "\\$1").replace(/\r?\n+/g, " ");
}

/** Text d'usuari pensat com a markdown però que ha de cabre en una cel·la/línia. */
export function mdLinia(s: string | null | undefined): string {
  if (!s) return "";
  return String(s).replace(/\|/g, "\\|").replace(/\r?\n+/g, " ").trim();
}

export function slug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/·/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

/** Etiqueta d'una opció d'un camp de `dades` (p.ex. MESURA cost.tipus INVERSIO → "Inversió"). */
export function etiquetaOpcio(tipus: TipusElementT, key: string, value: unknown): string {
  if (value == null || value === "") return "";
  const camp = TIPUS_CATALEG[tipus].camps.find((c) => c.key === key);
  const opt = camp?.options?.find((o) => o.value === String(value));
  return opt?.label ?? String(value);
}

/** Valor d'un camp de `dades` (amb etiqueta si és d'opcions). */
export function camp(tipus: TipusElementT, dades: Record<string, unknown> | null | undefined, key: string): string {
  const v = getPath(dades ?? {}, key);
  if (v == null || v === "") return "";
  if (Array.isArray(v)) return v.map(String).join(", ");
  if (typeof v === "boolean") return v ? "Sí" : "No";
  return etiquetaOpcio(tipus, key, v);
}

export function estatElement(tipus: TipusElementT, estat: ElementEstatT): string {
  return TIPUS_CATALEG[tipus].estats[estat] ?? estat;
}

export function toneElement(estat: ElementEstatT): Tone {
  switch (estat) {
    case "ACCEPTAT": return "success";
    case "EN_CURS": return "info";
    case "PENDENT": return "warn";
    default: return "neutral";
  }
}

export function tonePunt(estat: PuntEstatT): Tone {
  switch (estat) {
    case "APROVAT": return "success";
    case "EN_REVISIO": return "info";
    case "EN_DESENVOLUPAMENT": return "brand";
    case "ESBORRANY": return "warn";
    default: return "neutral";
  }
}

export function pillElement(tipus: TipusElementT, estat: ElementEstatT): Cell {
  return { text: estatElement(tipus, estat), tone: toneElement(estat) };
}

export function pillPunt(estat: PuntEstatT): Cell {
  return { text: PUNT_ESTAT_LABEL[estat] ?? estat, tone: tonePunt(estat) };
}

export function cellText(c: CellV): string {
  return typeof c === "string" ? c : c.text;
}

/** Text pla (sense marques de markdown inline) per a usos on no es renderitza markdown. */
export function plaDeMd(s: string): string {
  return s
    .replace(/\\([\\`*_[\]#|<>])/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/_(.+?)_/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
}

/** Desplaça els títols markdown (`#`) d'un text n nivells (màx. h6). */
export function desplacaTitolsMd(md: string, shift: number): string {
  if (!shift) return md;
  let enCodi = false;
  return md
    .split("\n")
    .map((l) => {
      if (/^\s*(```|~~~)/.test(l)) enCodi = !enCodi;
      if (enCodi) return l;
      return l.replace(/^(#{1,6})(\s)/, (_m, h: string, sp: string) => "#".repeat(Math.min(6, h.length + shift)) + sp);
    })
    .join("\n");
}
