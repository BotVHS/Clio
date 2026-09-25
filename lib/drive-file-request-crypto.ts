/**
 * Criptografia de les sol·licituds de fitxers (NOMÉS servidor, sense BD):
 *  - galeta signada (HMAC-SHA256) que acredita que s'ha introduït la contrasenya
 *  - hash de la IP (HMAC) per lligar les sessions de pujada sense desar la IP en clar
 * Testejat a __tests__/drive-file-request.test.ts.
 */

import crypto from "crypto";

const GRANT_VERSION = "v1";

/** Secret per signar: NEXTAUTH_SECRET (obligatori a producció, vegeu lib/env-validation). */
export function getFileRequestSecret(): string {
  const s = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!s) throw new Error("NEXTAUTH_SECRET no configurat");
  return s;
}

function hmac(secret: string, data: string): Buffer {
  // Clau derivada per a aquest ús: una signatura d'aquí mai és vàlida en un altre context
  const key = crypto.createHmac("sha256", secret).update("clio:drive-file-request").digest();
  return crypto.createHmac("sha256", key).update(data).digest();
}

/**
 * Empremta del hash de la contrasenya: canviar o treure la contrasenya invalida
 * totes les galetes emeses abans.
 */
export function passwordFingerprint(passwordHash: string | null | undefined): string {
  if (!passwordHash) return "-";
  return crypto.createHash("sha256").update(passwordHash).digest("base64url").slice(0, 22);
}

function grantPayload(shareId: string, pwFingerprint: string, exp: number): string {
  return `grant|${shareId}|${pwFingerprint}|${exp}`;
}

/** Signa una galeta "contrasenya verificada" per a la compartició, vàlida fins a `exp` (ms). */
export function signUploadGrant(shareId: string, pwFingerprint: string, exp: number, secret: string): string {
  const mac = hmac(secret, grantPayload(shareId, pwFingerprint, exp)).toString("base64url");
  return `${GRANT_VERSION}.${exp}.${mac}`;
}

/** Verifica la galeta (temps constant). */
export function verifyUploadGrant(
  token: string | null | undefined,
  shareId: string,
  pwFingerprint: string,
  secret: string,
  now: number = Date.now()
): boolean {
  if (!token || token.length > 200) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== GRANT_VERSION || !/^\d{1,15}$/.test(parts[1])) return false;
  const exp = Number(parts[1]);
  if (!Number.isSafeInteger(exp) || exp <= now) return false;
  const expected = hmac(secret, grantPayload(shareId, pwFingerprint, exp));
  let given: Buffer;
  try {
    given = Buffer.from(parts[2], "base64url");
  } catch {
    return false;
  }
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

/** Hash (HMAC) de la IP: mai es desa la IP en clar a les metadades de la sessió. */
export function hashIp(ip: string, secret: string): string {
  return hmac(secret, `ip|${ip}`).toString("hex").slice(0, 32);
}

/** Prefix de `UploadSessionMeta.userId` de totes les sessions d'una sol·licitud. */
export function fileRequestSessionPrefix(shareId: string): string {
  return `fr:${shareId}:`;
}

/** `UploadSessionMeta.userId` d'una sessió anònima: lligada a la compartició i a la IP. */
export function fileRequestSessionOwner(shareId: string, ipHash: string): string {
  return `${fileRequestSessionPrefix(shareId)}${ipHash}`;
}

/** Nom de la galeta (el camí la limita a /api/share/<token>/upload). */
export const UPLOAD_GRANT_COOKIE = "clio_fr_grant";
