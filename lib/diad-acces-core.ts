/**
 * Dia D — criptografia d'accés de camp (NOMÉS servidor, sense BD). Testejada a
 * __tests__/diad-acces.test.ts.
 *
 * - Enllaç màgic: 32 bytes aleatoris en base64url; a la BD només el SHA-256.
 * - PIN de 6 xifres (bcrypt a la BD), enviat per un canal diferent de l'enllaç.
 * - Galeta de sessió `clio_diad=v1.<sessioId>.<exp>.<hmac>` signada amb HMAC-SHA256
 *   amb una clau derivada (una signatura d'aquí no val en cap altre context).
 * - DNI i telèfon: hash HMAC per deduplicar sense guardar-los en clar.
 */

import crypto from "crypto";

export const GALETA_SESSIO = "clio_diad";
const VERSIO = "v1";
/** Durada màxima d'una sessió de camp */
export const DURADA_SESSIO_MS = 36 * 60 * 60 * 1000;
export const MAX_INTENTS_PIN = 5;
export const BLOQUEIG_PIN_MS = 15 * 60 * 1000;

function secretBase(): string {
  const s = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!s) throw new Error("NEXTAUTH_SECRET no configurat");
  return s;
}

/** Secret estable per als hash de dades personals (no ha de canviar entre reinicis). */
function secretDades(): string {
  const s = process.env.ENCRYPTION_KEY || process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!s) throw new Error("ENCRYPTION_KEY no configurat");
  return s;
}

function clauDerivada(secret: string, context: string): Buffer {
  return crypto.createHmac("sha256", secret).update(`clio:diad:${context}`).digest();
}

export function generaToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** PIN de 6 xifres uniforme (sense biaix de mòdul). */
export function generaPin(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

function mac(payload: string, secret: string): Buffer {
  return crypto.createHmac("sha256", clauDerivada(secret, "sessio")).update(payload).digest();
}

/** Valor de la galeta de sessió. */
export function signaGaleta(sessioId: string, exp: number, secret = secretBase()): string {
  return `${VERSIO}.${sessioId}.${exp}.${mac(`${VERSIO}|${sessioId}|${exp}`, secret).toString("base64url")}`;
}

/** Verifica la galeta (temps constant) i en retorna la sessió si és vàlida i no ha caducat. */
export function verificaGaleta(valor: string | null | undefined, now = Date.now(), secret?: string): { sessioId: string; exp: number } | null {
  if (!valor || valor.length > 300) return null;
  const parts = valor.split(".");
  if (parts.length !== 4 || parts[0] !== VERSIO) return null;
  const [, sessioId, expStr, firma] = parts;
  if (!/^[a-z0-9]{10,40}$/i.test(sessioId) || !/^\d{1,15}$/.test(expStr)) return null;
  const exp = Number(expStr);
  if (!Number.isSafeInteger(exp) || exp <= now) return null;
  let s: string;
  try {
    s = secret ?? secretBase();
  } catch {
    return null;
  }
  const esperat = mac(`${VERSIO}|${sessioId}|${exp}`, s);
  let donat: Buffer;
  try {
    donat = Buffer.from(firma, "base64url");
  } catch {
    return null;
  }
  if (donat.length !== esperat.length || !crypto.timingSafeEqual(donat, esperat)) return null;
  return { sessioId, exp };
}

/** Hash HMAC d'un DNI/NIE normalitzat (deduplicació sense desar-lo en clar). */
export function hashDni(dniNormalitzat: string, secret = secretDades()): string {
  return crypto.createHmac("sha256", clauDerivada(secret, "dni")).update(dniNormalitzat).digest("hex");
}

export function hashTelefon(telefonNormalitzat: string, secret = secretDades()): string {
  return crypto.createHmac("sha256", clauDerivada(secret, "telefon")).update(telefonNormalitzat).digest("hex");
}

/** Empremta curta del User-Agent (detecta canvis de dispositiu sense desar l'UA). */
export function hashUa(ua: string | null | undefined, secret = secretBase()): string | null {
  if (!ua) return null;
  return crypto.createHmac("sha256", clauDerivada(secret, "ua")).update(ua).digest("base64url").slice(0, 22);
}

/** Opcions de la galeta (httpOnly, Secure en producció, SameSite=Strict). */
export function opcionsGaleta(exp: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    expires: new Date(exp),
  };
}

/** Estat d'un accés en funció de les dates. */
export function estatAcces(a: { caducaAt: Date; revocatAt: Date | null; bloquejatFins: Date | null }, now = new Date()): "ACTIU" | "CADUCAT" | "REVOCAT" | "BLOQUEJAT" {
  if (a.revocatAt) return "REVOCAT";
  if (a.caducaAt.getTime() <= now.getTime()) return "CADUCAT";
  if (a.bloquejatFins && a.bloquejatFins.getTime() > now.getTime()) return "BLOQUEJAT";
  return "ACTIU";
}

/** Nou estat després d'un PIN incorrecte: comptador i bloqueig de 15 min al cinquè. */
export function despresDePinIncorrecte(intents: number, now = new Date()): { intentsFallits: number; bloquejatFins: Date | null } {
  const n = intents + 1;
  if (n >= MAX_INTENTS_PIN) return { intentsFallits: 0, bloquejatFins: new Date(now.getTime() + BLOQUEIG_PIN_MS) };
  return { intentsFallits: n, bloquejatFins: null };
}

/**
 * Resultat d'un intent de PIN que ja s'ha comptat de manera atòmica a la BD (`n` = intents
 * fallits comptant aquest). Reservar l'intent ABANS de comparar el PIN evita que moltes
 * peticions simultànies (llegint totes el mateix comptador) facin més de MAX_INTENTS_PIN
 * proves abans del bloqueig. `data` = canvis a desar (null = cap).
 */
export function resultatIntentPin(
  n: number,
  correcte: boolean,
  now = new Date()
): { resultat: "OK" | "INCORRECTE" | "BLOQUEJAT"; data: { intentsFallits: number; bloquejatFins: Date } | null } {
  const bloqueig = { intentsFallits: 0, bloquejatFins: new Date(now.getTime() + BLOQUEIG_PIN_MS) };
  if (n > MAX_INTENTS_PIN) return { resultat: "BLOQUEJAT", data: bloqueig };
  if (correcte) return { resultat: "OK", data: null };
  if (n >= MAX_INTENTS_PIN) return { resultat: "BLOQUEJAT", data: bloqueig };
  return { resultat: "INCORRECTE", data: null };
}

/**
 * La galeta només val al dispositiu on s'ha iniciat la sessió: si la sessió té empremta
 * d'User-Agent, la petició n'ha de dur un que hi coincideixi. Ometre la capçalera NO salta
 * la comprovació (una galeta robada es podria fer servir sense User-Agent).
 */
export function uaCoincideix(uaHashSessio: string | null | undefined, uaHashPeticio: string | null | undefined): boolean {
  if (!uaHashSessio) return true;
  return !!uaHashPeticio && uaHashPeticio === uaHashSessio;
}
