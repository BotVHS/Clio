/**
 * "Recorda aquest dispositiu" — permet saltar el segon factor (TOTP/passkey)
 * en un dispositiu concret durant 30 dies, marcat amb el checkbox al pas 2 del
 * login. El token viu en una cookie httpOnly (mai en JS del client) i només es
 * guarda el seu hash SHA-256 a BD — mateix criteri que els tokens OAuth de MCP
 * (lib/mcp-oauth.ts): lookup ràpid i determinista, no cal bcrypt per a un
 * secret d'alta entropia generat per nosaltres.
 */

import crypto from "crypto";
import { prisma } from "./prisma";

export const REMEMBER_DEVICE_COOKIE = "clio_remember_device";
export const REMEMBER_DEVICE_DAYS = 30;

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

/** Llegeix una cookie concreta directament de la capçalera Cookie (disponible a authorize(), on `request` és un Request natiu sense helper .cookies). */
export function getCookieFromHeader(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

/** Crea un dispositiu de confiança nou i retorna el valor a desar a la cookie (`id.token`). */
export async function createTrustedDevice(
  userId: string,
  meta: { userAgent?: string | null; ipAddress?: string | null }
): Promise<{ cookieValue: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + REMEMBER_DEVICE_DAYS * 24 * 60 * 60 * 1000);

  const device = await prisma.trustedDevice.create({
    data: {
      userId,
      tokenHash: sha256(rawToken),
      userAgent: meta.userAgent ?? null,
      ipAddress: meta.ipAddress ?? null,
      expiresAt,
    },
    select: { id: true },
  });

  return { cookieValue: `${device.id}.${rawToken}`, expiresAt };
}

/**
 * Verifica el valor de la cookie contra la BD per a un usuari concret.
 * Actualitza `lastUsedAt` si és vàlid (best-effort, no bloqueja el resultat).
 */
export async function verifyTrustedDevice(cookieValue: string | null, userId: string): Promise<boolean> {
  if (!cookieValue) return false;
  const dotIndex = cookieValue.indexOf(".");
  if (dotIndex < 0) return false;
  const id = cookieValue.slice(0, dotIndex);
  const rawToken = cookieValue.slice(dotIndex + 1);
  if (!id || !rawToken) return false;

  const device = await prisma.trustedDevice.findUnique({ where: { id } });
  if (!device || device.userId !== userId || device.revokedAt || device.expiresAt < new Date()) {
    return false;
  }

  const expected = Buffer.from(device.tokenHash);
  const actual = Buffer.from(sha256(rawToken));
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return false;
  }

  prisma.trustedDevice.update({ where: { id }, data: { lastUsedAt: new Date() } }).catch(() => null);
  return true;
}
