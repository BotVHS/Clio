/**
 * Gestió de quotes d'emmagatzematge per al mòdul Drive.
 */

import { prisma } from "./prisma";

const DEFAULT_QUOTA_BYTES =
  BigInt(parseInt(process.env.DRIVE_DEFAULT_QUOTA_GB ?? "100", 10)) *
  BigInt(1_073_741_824); // GB → bytes

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Obté (o crea si no existeix) la quota d'un usuari.
 */
export async function getQuota(userId: string) {
  return prisma.driveQuota.upsert({
    where: { userId },
    update: {},
    create: {
      userId,
      limitBytes: DEFAULT_QUOTA_BYTES,
      usedBytes: BigInt(0),
    },
  });
}

/**
 * Comprova si l'usuari té prou espai per a `bytesNeeded`.
 * Llança un error si no hi ha prou quota.
 */
export async function checkQuota(userId: string, bytesNeeded: bigint): Promise<void> {
  const quota = await getQuota(userId);
  if (quota.usedBytes + bytesNeeded > quota.limitBytes) {
    throw new Error("Quota d'emmagatzematge exhaurida");
  }
}

/**
 * Incrementa els bytes usats.
 */
export async function incrementUsed(userId: string, bytes: bigint): Promise<void> {
  await prisma.driveQuota.upsert({
    where: { userId },
    update: { usedBytes: { increment: bytes } },
    create: {
      userId,
      limitBytes: DEFAULT_QUOTA_BYTES,
      usedBytes: bytes,
    },
  });
}

/**
 * Decrementa els bytes usats (sense baixar de zero).
 */
export async function decrementUsed(userId: string, bytes: bigint): Promise<void> {
  const quota = await getQuota(userId);
  const newUsed = quota.usedBytes > bytes ? quota.usedBytes - bytes : BigInt(0);
  await prisma.driveQuota.update({
    where: { userId },
    data: { usedBytes: newUsed },
  });
}

/**
 * Retorna les estadístiques de quota formades per al frontend.
 */
export async function getQuotaStats(userId: string) {
  const quota = await getQuota(userId);
  return {
    usedBytes: quota.usedBytes.toString(),
    limitBytes: quota.limitBytes.toString(),
    usedGB: Number(quota.usedBytes) / 1_073_741_824,
    limitGB: Number(quota.limitBytes) / 1_073_741_824,
    percentUsed:
      quota.limitBytes > BigInt(0)
        ? Math.round((Number(quota.usedBytes) / Number(quota.limitBytes)) * 100)
        : 0,
  };
}
