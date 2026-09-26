/**
 * Marca d'aigua dinàmica del Drive — part pura (sense BD, sense pdf-lib/sharp).
 * Testejat a __tests__/drive-watermark-core.test.ts.
 *
 * Cada còpia lliurada amb marca d'aigua porta un identificador de traça curt
 * (10 caràcters base32 RFC 4648, ~50 bits) que permet saber a qui es va lliurar
 * (vegeu DriveEntrega a prisma/schema.prisma):
 *  - visible:   "Nom Cognom · email · data · IP · #TRACEID"
 *  - invisible: metadades ("CLIO-TRACE:TRACEID") + text minúscul gairebé blanc (PDF)
 */

import crypto from "crypto";

export const TRACE_ID_LENGTH = 10;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
/** Prefix del marcador invisible */
export const TRACE_MARKER = "CLIO-TRACE:";

/** Mida màxima (bytes) d'un fitxer al qual s'aplica marca d'aigua (es carrega sencer en memòria) */
export function watermarkMaxBytes(): number {
  const mb = Number(process.env.DRIVE_WATERMARK_MAX_MB);
  return (Number.isFinite(mb) && mb > 0 ? mb : 100) * 1024 * 1024;
}

/** Identificador de traça aleatori (base32, sense ambigüitats de majúscules) */
export function newTraceId(): string {
  const bytes = crypto.randomBytes(TRACE_ID_LENGTH);
  let out = "";
  for (let i = 0; i < TRACE_ID_LENGTH; i++) out += BASE32[bytes[i] & 31];
  return out;
}

export function isValidTraceId(s: unknown): s is string {
  return typeof s === "string" && new RegExp(`^[A-Z2-7]{${TRACE_ID_LENGTH}}$`).test(s);
}

/** Normalitza una entrada manual ("#abcd efgh 23", "CLIO-TRACE:…") → id vàlid o null */
export function normalizeTraceId(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const clean = input.toUpperCase().replace(/^.*CLIO-TRACE:/, "").replace(/[^A-Z2-7]/g, "");
  return isValidTraceId(clean) ? clean : null;
}

export type TraceSource = "metadata" | "hidden-text" | "visible-text" | "raw" | "manual";

export interface TraceCandidate {
  traceId: string;
  source: TraceSource;
}

/**
 * Busca identificadors de traça en un text (metadades, text extret…).
 * Primer els marcadors explícits (CLIO-TRACE:XXXX), després els "#XXXX" del text visible.
 */
export function findTraceIds(text: string, source: TraceSource, visibleSource: TraceSource = "visible-text"): TraceCandidate[] {
  const out: TraceCandidate[] = [];
  const seen = new Set<string>();
  const push = (id: string, src: TraceSource) => {
    if (!seen.has(id)) {
      seen.add(id);
      out.push({ traceId: id, source: src });
    }
  };
  const marker = new RegExp(`CLIO-TRACE:\\s*([A-Z2-7]{${TRACE_ID_LENGTH}})(?![A-Z2-7])`, "g");
  let m: RegExpExecArray | null;
  while ((m = marker.exec(text))) push(m[1], source);
  const visible = new RegExp(`#\\s?([A-Z2-7]{${TRACE_ID_LENGTH}})(?![A-Za-z0-9])`, "g");
  while ((m = visible.exec(text))) push(m[1], visibleSource);
  return out;
}

/** Fusiona llistes de candidats conservant l'ordre (el primer origen guanya) */
export function mergeCandidates(...lists: TraceCandidate[][]): TraceCandidate[] {
  const seen = new Set<string>();
  const out: TraceCandidate[] = [];
  for (const list of lists) {
    for (const c of list) {
      if (!seen.has(c.traceId)) {
        seen.add(c.traceId);
        out.push(c);
      }
    }
  }
  return out;
}

// ─── Text visible ────────────────────────────────────────────────────────────

/** Caràcters extra de WinAnsi (fonts estàndard de pdf-lib) fora de Latin-1 */
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

/**
 * Deixa el text representable amb WinAnsi (Helvetica de pdf-lib): les lletres
 * catalanes (à, ç, ï, l·l…) hi són; la resta es translitera o es substitueix per "?".
 */
export function toWinAnsi(s: string): string {
  let out = "";
  for (const ch of s.replace(/[\r\n\t]+/g, " ")) {
    const code = ch.codePointAt(0)!;
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.includes(ch)) {
      out += ch;
      continue;
    }
    if (ch === "ŀ") { out += "l·"; continue; }
    if (ch === "Ŀ") { out += "L·"; continue; }
    const base = ch.normalize("NFKD").replace(/[̀-ͯ]/g, "");
    out += /^[\x20-\x7e]+$/.test(base) ? base : "?";
  }
  return out;
}

/** Data llegible en hora de Barcelona: "25/09/2026 14:03" */
export function formatWatermarkDate(d: Date): string {
  try {
    return new Intl.DateTimeFormat("ca-ES", {
      timeZone: "Europe/Madrid",
      day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
    }).format(d).replace(",", "");
  } catch {
    return d.toISOString().slice(0, 16).replace("T", " ");
  }
}

export interface WatermarkIdentity {
  /** Nom del destinatari (o "Enllaç públic") */
  nom: string;
  email?: string | null;
  ip?: string | null;
  date: Date;
  traceId: string;
}

/** Línia visible: "Nom Cognom · email · data · IP · #TRACEID" (parts buides s'ometen) */
export function buildWatermarkLine(id: WatermarkIdentity): string {
  const parts = [id.nom, id.email, formatWatermarkDate(id.date), id.ip, `#${id.traceId}`]
    .map((p) => (p ?? "").toString().trim())
    .filter(Boolean);
  const line = toWinAnsi(parts.join(" · "));
  return line.length > 180 ? line.slice(0, 180) : line;
}

// ─── Tipus suportats ─────────────────────────────────────────────────────────

export type WatermarkKind = "pdf" | "image";

const IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);

/** Tipus al qual es pot aplicar marca d'aigua (null = no suportat) */
export function watermarkKind(mime: string | null | undefined): WatermarkKind | null {
  const m = (mime ?? "").toLowerCase().split(";")[0].trim();
  if (m === "application/pdf") return "pdf";
  if (IMAGE_MIMES.has(m)) return "image";
  return null;
}

// ─── Política ────────────────────────────────────────────────────────────────

export interface WatermarkPolicyInput {
  /** Algun node de la cadena (node o avantpassat) té `marcaAigua` */
  inheritedFlag: boolean;
  /** Lliurament per un enllaç públic (sense login) */
  publicShare?: boolean;
  /** Resultat de les polítiques registrades (p. ex. etiquetes de confidencialitat) */
  pluginVotes?: boolean[];
}

/** Regla pura: cal aplicar marca d'aigua? */
export function decideWatermark(input: WatermarkPolicyInput, env: Record<string, string | undefined> = process.env): boolean {
  if (input.inheritedFlag) return true;
  if (input.publicShare && env.DRIVE_WATERMARK_PUBLIC_SHARES === "1") return true;
  return (input.pluginVotes ?? []).some(Boolean);
}

/** HMAC de la IP (mai es desa en clar). Clau: DRIVE_WATERMARK_IP_SECRET o AUTH_SECRET/NEXTAUTH_SECRET */
export function hashIp(ip: string | null | undefined, secret?: string): string | null {
  if (!ip) return null;
  const key = secret ?? process.env.DRIVE_WATERMARK_IP_SECRET ?? process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "clio-drive-watermark";
  return crypto.createHmac("sha256", key).update(ip.trim()).digest("hex");
}
