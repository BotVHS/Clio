/**
 * Restabliment de contrasenya per correu — ISO/IEC 27001:2022 A.8.5.
 *
 * Token d'un sol ús (1 h de validesa), hash SHA-256 a BD (mateix criteri que
 * lib/trusted-device.ts). Limitat a MONTHLY_LIMIT sol·licituds per usuari i
 * mes natural per evitar abús (spam de correus, esgotament del servei SMTP).
 */

import crypto from "crypto";
import { prisma } from "./prisma";

export const MONTHLY_LIMIT = 3;
const TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hora

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function startOfMonth(): Date {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** Nombre de sol·licituds ja fetes aquest mes natural per aquest usuari. */
export async function countResetsThisMonth(userId: string): Promise<number> {
  return prisma.passwordResetToken.count({
    where: { userId, createdAt: { gte: startOfMonth() } },
  });
}

export async function hasReachedMonthlyLimit(userId: string): Promise<boolean> {
  return (await countResetsThisMonth(userId)) >= MONTHLY_LIMIT;
}

/** Crea un token de restabliment i retorna el valor en clar (només aquest cop). */
export async function createResetToken(userId: string, ipAddress: string | null): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  await prisma.passwordResetToken.create({
    data: {
      userId,
      tokenHash: sha256(rawToken),
      expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
      ipAddress,
    },
  });
  return rawToken;
}

export interface ResetTokenVerification {
  valid: boolean;
  tokenId?: string;
  userId?: string;
}

/** Verifica un token en clar (sense consumir-lo) i retorna l'usuari associat si és vàlid. */
export async function verifyResetToken(rawToken: string): Promise<ResetTokenVerification> {
  if (!rawToken) return { valid: false };
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: sha256(rawToken) },
  });
  if (!record || record.usedAt || record.expiresAt < new Date()) return { valid: false };
  return { valid: true, tokenId: record.id, userId: record.userId };
}

export async function consumeResetToken(tokenId: string): Promise<void> {
  await prisma.passwordResetToken.update({ where: { id: tokenId }, data: { usedAt: new Date() } });
}
