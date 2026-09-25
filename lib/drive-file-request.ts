/**
 * Sol·licituds de fitxers ("file requests"): enllaços públics (DriveShare PUBLIC
 * amb permís NOMES_PUJADA) que només permeten PUJAR fitxers a una carpeta.
 *
 * Helpers purs (sense BD ni Node): validació de la configuració, de les dades de
 * qui puja, límits, comprovació d'Origin i serialització. Els fa servir el
 * servidor (rutes /api/share/[id]/upload/* i /api/drive/nodes/[id]/share) i
 * alguns també el client. Testejats a __tests__/drive-file-request.test.ts.
 */

import { parseExpiresAt, type ParseResult } from "./drive-share-management";
import { validateFileName } from "./drive-upload";

// ─── Límits ────────────────────────────────────────────────────────────────────

export const FILE_REQUEST_PERMIS = "NOMES_PUJADA" as const;

export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 128;
export const MISSATGE_MAX_LENGTH = 1000;
export const UPLOADER_NOM_MAX_LENGTH = 80;
export const UPLOADER_EMAIL_MAX_LENGTH = 254;
/** Màxim configurable de bytes totals d'una sol·licitud (1 TB) */
export const MAX_BYTES_LIMIT = 1024 ** 4;
/** Màxim configurable de fitxers d'una sol·licitud */
export const MAX_FITXERS_LIMIT = 10_000;
/** Vida de la galeta que acredita que s'ha introduït la contrasenya (2 h) */
export const UPLOAD_GRANT_TTL_MS = 2 * 60 * 60 * 1000;

// ─── Configuració (creació / edició per part del propietari) ─────────────────

export interface FileRequestConfig {
  /** undefined → no canviar (en editar); null → sense contrasenya; string → nova contrasenya */
  password: string | null | undefined;
  maxBytes: bigint | null;
  maxFitxers: number | null;
  missatge: string | null;
  expiresAt: Date | null;
}

/** Treu caràcters de control (conserva salts de línia i tabuladors si `multiline`). */
export function stripControlChars(s: string, multiline = false): string {
  // eslint-disable-next-line no-control-regex
  const re = multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁦-⁩]/g
    // eslint-disable-next-line no-control-regex
    : /[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g;
  return s.replace(re, "");
}

function parseOptionalPositiveInt(
  v: unknown,
  max: number,
  label: string
): ParseResult<number | null> {
  if (v === undefined || v === null || v === "") return { ok: true, value: null };
  let n: number;
  if (typeof v === "number") n = v;
  else if (typeof v === "string" && /^\d{1,16}$/.test(v.trim())) n = Number(v.trim());
  else return { ok: false, error: `${label} no vàlid` };
  if (!Number.isSafeInteger(n) || n < 1) return { ok: false, error: `${label} ha de ser un enter positiu` };
  if (n > max) return { ok: false, error: `${label} massa gran` };
  return { ok: true, value: n };
}

/**
 * Valida el cos de POST /api/drive/nodes/[id]/share per a una sol·licitud de
 * fitxers: { password?, maxBytes?, maxFitxers?, missatge?, expiresAt? }.
 */
export function parseFileRequestConfig(body: unknown, now: number = Date.now()): ParseResult<FileRequestConfig> {
  if (!body || typeof body !== "object") return { ok: false, error: "Cos invàlid" };
  const b = body as Record<string, unknown>;

  let password: string | null | undefined;
  if (b.password === undefined) password = undefined;
  else if (b.password === null || b.password === "") password = null;
  else if (typeof b.password !== "string") return { ok: false, error: "Contrasenya no vàlida" };
  else {
    if (b.password.length < PASSWORD_MIN_LENGTH) {
      return { ok: false, error: `La contrasenya ha de tenir almenys ${PASSWORD_MIN_LENGTH} caràcters` };
    }
    if (b.password.length > PASSWORD_MAX_LENGTH) return { ok: false, error: "Contrasenya massa llarga" };
    password = b.password;
  }

  const mb = parseOptionalPositiveInt(b.maxBytes, MAX_BYTES_LIMIT, "Límit de mida");
  if (!mb.ok) return mb;
  const mf = parseOptionalPositiveInt(b.maxFitxers, MAX_FITXERS_LIMIT, "Límit de fitxers");
  if (!mf.ok) return mf;

  let missatge: string | null = null;
  if (b.missatge !== undefined && b.missatge !== null) {
    if (typeof b.missatge !== "string") return { ok: false, error: "Missatge no vàlid" };
    const m = stripControlChars(b.missatge, true).trim();
    if (m.length > MISSATGE_MAX_LENGTH) {
      return { ok: false, error: `El missatge no pot superar ${MISSATGE_MAX_LENGTH} caràcters` };
    }
    missatge = m || null;
  }

  const exp = b.expiresAt === undefined ? { ok: true as const, value: null } : parseExpiresAt(b.expiresAt, now);
  if (!exp.ok) return exp;

  return {
    ok: true,
    value: {
      password,
      maxBytes: mb.value === null ? null : BigInt(mb.value),
      maxFitxers: mf.value,
      missatge,
      expiresAt: exp.value,
    },
  };
}

// ─── Dades de qui puja ────────────────────────────────────────────────────────

export interface UploaderInfo {
  nom: string | null;
  email: string | null;
}

// Prou estricte per rebutjar injeccions (espais, cometes, <>), sense pretendre ser RFC 5322
const EMAIL_RE = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

/** Valida el nom i l'email opcionals de qui puja (tots dos opcionals). */
export function parseUploaderInfo(nomRaw: unknown, emailRaw: unknown): ParseResult<UploaderInfo> {
  let nom: string | null = null;
  if (nomRaw !== undefined && nomRaw !== null && nomRaw !== "") {
    if (typeof nomRaw !== "string") return { ok: false, error: "Nom no vàlid" };
    const n = stripControlChars(nomRaw).replace(/\s+/g, " ").trim();
    if (n.length > UPLOADER_NOM_MAX_LENGTH) {
      return { ok: false, error: `El nom no pot superar ${UPLOADER_NOM_MAX_LENGTH} caràcters` };
    }
    nom = n || null;
  }
  let email: string | null = null;
  if (emailRaw !== undefined && emailRaw !== null && emailRaw !== "") {
    if (typeof emailRaw !== "string") return { ok: false, error: "Email no vàlid" };
    const e = emailRaw.trim();
    if (e.length > UPLOADER_EMAIL_MAX_LENGTH || !EMAIL_RE.test(e)) return { ok: false, error: "Email no vàlid" };
    email = e.toLowerCase();
  }
  return { ok: true, value: { nom, email } };
}

/**
 * Subcarpeta on es desen els fitxers: "Pujades de <nom>" si qui puja ha indicat
 * el nom; si no, null (directament a la carpeta de la sol·licitud).
 * El nom es sanititza perquè sigui un nom de carpeta vàlid.
 */
export function uploadSubfolderName(nom: string | null | undefined): string | null {
  if (!nom) return null;
  const clean = stripControlChars(nom)
    .replace(/[/\\:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.\s]+$/, "")
    .slice(0, UPLOADER_NOM_MAX_LENGTH)
    .trim();
  if (!clean) return null;
  const folder = `Pujades de ${clean}`;
  return validateFileName(folder) ? null : folder;
}

// ─── Límits de la sol·licitud ─────────────────────────────────────────────────

export interface FileRequestUsage {
  maxBytes: bigint | null;
  maxFitxers: number | null;
  usos: number;
  bytesRebuts: bigint;
  /** Pujades en curs (sessions no completades) d'aquesta sol·licitud */
  pendingFiles: number;
  pendingBytes: number;
}

/**
 * Comprova si s'hi pot afegir un fitxer de `mida` bytes, comptant els ja rebuts
 * i les pujades en curs. Retorna un missatge d'error o null.
 */
export function checkFileRequestLimits(u: FileRequestUsage, mida: number): string | null {
  if (u.maxFitxers !== null && u.usos + u.pendingFiles + 1 > u.maxFitxers) {
    return "S'ha arribat al nombre màxim de fitxers d'aquesta sol·licitud";
  }
  if (u.maxBytes !== null && u.bytesRebuts + BigInt(u.pendingBytes) + BigInt(mida) > u.maxBytes) {
    return "El fitxer supera l'espai disponible d'aquesta sol·licitud";
  }
  return null;
}

// ─── Origin (anti-CSRF) ───────────────────────────────────────────────────────

/**
 * Les rutes /api/share/ estan exemptes del check CSRF del middleware (són
 * públiques). Les de pujada canvien estat, així que exigeixen:
 *  - Sec-Fetch-Site, si hi és, igual a "same-origin" (ni "cross-site" ni "same-site")
 *  - per a mètodes que no són GET/HEAD: capçalera Origin PRESENT i amb el mateix
 *    host que l'aplicació (els navegadors l'envien sempre en POST/PUT/DELETE).
 * `allowedHosts`: host de la petició (Host / X-Forwarded-Host) i el de NEXTAUTH_URL.
 */
export function isAllowedOrigin(opts: {
  method: string;
  origin: string | null;
  secFetchSite: string | null;
  allowedHosts: readonly (string | null | undefined)[];
}): boolean {
  const sfs = opts.secFetchSite?.toLowerCase() ?? null;
  if (sfs && sfs !== "same-origin") return false;
  const safe = opts.method === "GET" || opts.method === "HEAD";
  if (!opts.origin || opts.origin === "null") return safe && !opts.origin;
  let host: string;
  try {
    const u = new URL(opts.origin);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    host = u.host.toLowerCase();
  } catch {
    return false;
  }
  return opts.allowedHosts.some((h) => !!h && h.toLowerCase() === host);
}

// ─── Serialització ────────────────────────────────────────────────────────────

/**
 * Converteix una fila DriveShare a JSON segur: BigInt → string i MAI no
 * exposa `passwordHash` (només `hasPassword`).
 */
export type SerializedShare<T> = Omit<T, "passwordHash" | "maxBytes" | "bytesRebuts"> & {
  hasPassword?: boolean;
  maxBytes?: string | null;
  bytesRebuts?: string;
};

export function serializeShare<T extends object>(share: T): SerializedShare<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(share)) {
    if (k === "passwordHash") continue;
    out[k] = typeof v === "bigint" ? v.toString() : v;
  }
  if ("passwordHash" in share) out.hasPassword = !!(share as { passwordHash?: unknown }).passwordHash;
  return out as SerializedShare<T>;
}
