/**
 * Gestió de quotes d'emmagatzematge per al mòdul Drive.
 */

import { prisma } from "./prisma";

function parseQuotaGb(val: string | undefined): bigint {
  const n = parseInt(val ?? "100", 10);
  if (isNaN(n) || n <= 0) {
    // Fallback segur: 100 GB
    return BigInt(100) * BigInt(1_073_741_824);
  }
  return BigInt(n) * BigInt(1_073_741_824);
}

const DEFAULT_QUOTA_BYTES = parseQuotaGb(process.env.DRIVE_DEFAULT_QUOTA_GB);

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
 * Comprova i incrementa la quota ATÒMICAMENT en una sola transacció serialitzable.
 * Evita la race condition TOCTOU entre checkQuota() i incrementUsed() separats.
 * Llança un error si la quota és insuficient (la transacció fa rollback automàticament).
 */
export async function reserveAndIncrementQuota(
  userId: string,
  bytes: bigint
): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      // Upsert per assegurar que la fila existeix i llegir-la amb lock
      await tx.driveQuota.upsert({
        where: { userId },
        update: {},
        create: { userId, limitBytes: DEFAULT_QUOTA_BYTES, usedBytes: BigInt(0) },
      });
      const quota = await tx.driveQuota.findUniqueOrThrow({ where: { userId } });
      if (quota.usedBytes + bytes > quota.limitBytes) {
        throw new Error("Quota d'emmagatzematge exhaurida");
      }
      await tx.driveQuota.update({
        where: { userId },
        data: { usedBytes: { increment: bytes } },
      });
    },
    { isolationLevel: "Serializable" }
  );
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
