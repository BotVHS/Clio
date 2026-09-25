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

/** Error específic de quota exhaurida (per distingir-lo d'errors de BD). */
export class QuotaExceededError extends Error {
  constructor() {
    super("Quota d'emmagatzematge exhaurida");
    this.name = "QuotaExceededError";
  }
}

/** Assegura que existeix la fila de quota (tolerant a creacions concurrents). */
async function ensureQuotaRow(userId: string): Promise<void> {
  try {
    await getQuota(userId);
  } catch (err) {
    // P2002: una altra petició concurrent ha creat la fila just ara — ja existeix
    if ((err as { code?: string }).code !== "P2002") throw err;
  }
}

/**
 * Comprova i incrementa la quota ATÒMICAMENT amb un únic UPDATE condicional.
 * Evita la race condition TOCTOU entre checkQuota() i incrementUsed() separats.
 *
 * Abans es feia amb una transacció Serializable, però amb pujades concurrents
 * del mateix usuari (p.ex. 3 fitxers en paral·lel) Postgres avortava
 * transaccions per conflicte de serialització (P2034) i l'usuari rebia
 * "Quota insuficient" tot i tenir espai. L'UPDATE condicional és atòmic per
 * fila i no pateix aquest problema.
 *
 * Llança QuotaExceededError si la quota és insuficient.
 */
export async function reserveAndIncrementQuota(
  userId: string,
  bytes: bigint
): Promise<void> {
  if (bytes < BigInt(0)) throw new Error("bytes ha de ser >= 0");
  await ensureQuotaRow(userId);
  const updated = await prisma.$executeRaw`
    UPDATE "DriveQuota"
       SET "usedBytes" = "usedBytes" + ${bytes}, "updatedAt" = NOW()
     WHERE "userId" = ${userId}
       AND "usedBytes" + ${bytes} <= "limitBytes"
  `;
  if (updated === 0) throw new QuotaExceededError();
}

/**
 * Decrementa els bytes usats (sense baixar de zero), de manera atòmica.
 * Abans es llegia i s'escrivia el valor absolut, i una pujada concurrent
 * entre la lectura i l'escriptura perdia el seu increment.
 */
export async function decrementUsed(userId: string, bytes: bigint): Promise<void> {
  if (bytes <= BigInt(0)) return;
  await ensureQuotaRow(userId);
  await prisma.$executeRaw`
    UPDATE "DriveQuota"
       SET "usedBytes" = GREATEST("usedBytes" - ${bytes}, 0), "updatedAt" = NOW()
     WHERE "userId" = ${userId}
  `;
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
