/**
 * Bloqueig d'edició dels documents del Drive (part amb BD). NOMÉS servidor.
 * La regla és a lib/drive-lock-core.ts (pura i testejada).
 *
 * Les operacions del bloqueig fan servir SQL cru perquè NO toquin `updatedAt`
 * (el heartbeat cada 60 s canviaria la data de modificació del fitxer a les llistes).
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { DRIVE_LOCK_TTL_MS, decideContentSave, isLockLive, type DriveLockState } from "./drive-lock-core";

export interface DriveLockHolder {
  id: string;
  nom: string;
}

export interface DriveLockInfo {
  bloquejatPer: DriveLockHolder | null;
  fins: string | null;
}

async function userName(id: string): Promise<DriveLockHolder> {
  const u = await prisma.user.findUnique({ where: { id }, select: { id: true, name: true } });
  return { id, nom: u?.name ?? "Un altre usuari" };
}

/** Estat del bloqueig (només si és viu: un de caducat es retorna com a lliure). */
export async function getDriveLockInfo(nodeId: string, now = new Date()): Promise<DriveLockInfo> {
  const n = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: { bloquejatPerId: true, bloquejatFins: true, bloquejatPer: { select: { id: true, name: true } } },
  });
  if (!n || !isLockLive(n, now)) return { bloquejatPer: null, fins: null };
  return {
    bloquejatPer: { id: n.bloquejatPerId!, nom: n.bloquejatPer?.name ?? "Un altre usuari" },
    fins: n.bloquejatFins!.toISOString(),
  };
}

export type AcquireResult =
  | { ok: true; fins: Date }
  | { ok: false; bloquejatPer: DriveLockHolder; fins: Date };

/**
 * Adquireix o renova el bloqueig amb un únic UPDATE condicional (atòmic): només
 * si no n'hi ha, ha caducat o ja és de l'usuari (o `forcar`, que decideix qui crida).
 */
export async function acquireDriveLock(
  nodeId: string,
  userId: string,
  opts: { forcar?: boolean; now?: Date } = {}
): Promise<AcquireResult> {
  const now = opts.now ?? new Date();
  const fins = new Date(now.getTime() + DRIVE_LOCK_TTL_MS);
  const forcar = opts.forcar === true;
  // Les columnes són TIMESTAMP (sense zona) en UTC, com les escriu Prisma. Un
  // paràmetre Date del SQL cru arriba com a timestamptz i Postgres el convertiria
  // amb la zona horària de la sessió: amb una BD que no sigui UTC el bloqueig es
  // desava desplaçat unes hores (i caducava a l'instant). Es converteix a UTC explícitament.
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    UPDATE "DriveNode"
    SET "bloquejatPerId" = ${userId}, "bloquejatFins" = (${fins}::timestamptz AT TIME ZONE 'UTC')
    WHERE id = ${nodeId}
      AND (${forcar} OR "bloquejatPerId" IS NULL OR "bloquejatFins" IS NULL
           OR "bloquejatFins" <= (${now}::timestamptz AT TIME ZONE 'UTC') OR "bloquejatPerId" = ${userId})
    RETURNING id
  `;
  if (rows.length) return { ok: true, fins };
  const cur = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: { bloquejatPerId: true, bloquejatFins: true },
  });
  return {
    ok: false,
    bloquejatPer: await userName(cur?.bloquejatPerId ?? ""),
    fins: cur?.bloquejatFins ?? fins,
  };
}

/** Allibera el bloqueig si és de l'usuari (o sempre, si `isAdmin`). Retorna si s'ha alliberat. */
export async function releaseDriveLock(nodeId: string, userId: string, isAdmin: boolean): Promise<boolean> {
  const n = await prisma.$executeRaw`
    UPDATE "DriveNode" SET "bloquejatPerId" = NULL, "bloquejatFins" = NULL
    WHERE id = ${nodeId} AND "bloquejatPerId" IS NOT NULL
      AND (${isAdmin} OR "bloquejatPerId" = ${userId})
  `;
  return n > 0;
}

/**
 * Hi ha hagut un canvi de CONTINGUT des de `base`? Cada desat (editor, restaurar
 * una versió) crea una DriveVersion; el processament IA o renomenar, no.
 */
export async function contentChangedSince(nodeId: string, base: Date): Promise<boolean> {
  const v = await prisma.driveVersion.findFirst({
    where: { nodeId, createdAt: { gt: base } },
    select: { id: true },
  });
  return !!v;
}

/** Últim usuari que n'ha desat el contingut (per al missatge de conflicte). */
export async function lastContentEditor(nodeId: string): Promise<DriveLockHolder | null> {
  const v = await prisma.driveVersion.findFirst({
    where: { nodeId },
    orderBy: { versio: "desc" },
    select: { creatPer: true },
  });
  return v?.creatPer ? userName(v.creatPer) : null;
}

export type ClaimResult =
  | { ok: true; claimedAt: Date; versionCreated: boolean }
  | { ok: false; status: 404 | 409 | 423; body: Record<string, unknown> };

/**
 * Reclama un desat de contingut (PUT content) de manera atòmica, ABANS d'escriure
 * el fitxer: comprova bloqueig + versió (decideContentSave) i fa un compare-and-set
 * `updateMany where updatedAt = <llegit>` que, en la mateixa transacció, crea la
 * DriveVersion de la còpia anterior. Així un desat concurrent o bé veu el
 * `updatedAt` antic i el seu CAS falla (i reintenta), o bé veu el nou juntament
 * amb la versió (→ 409). Mai dos desats amb la mateixa base.
 */
export async function claimContentSave(
  nodeId: string,
  userId: string,
  opts: {
    baseUpdatedAt: Date | null;
    forcar: boolean;
    /** Còpia del contingut anterior ja feta al disc (null si no n'hi ha) */
    version: {
      versio: number; rutaFisica: string; mida: bigint;
      /** Xifratge en repòs de la còpia (lib/drive-encryption-at-rest) */
      encryptedFileKey?: string | null; encryptionIV?: string | null; encryptionAuthTag?: string | null;
    } | null;
  }
): Promise<ClaimResult> {
  let version = opts.version;
  for (let attempt = 0; attempt < 3; attempt++) {
    const now = new Date();
    const cur = await prisma.driveNode.findUnique({
      where: { id: nodeId },
      select: { updatedAt: true, bloquejatPerId: true, bloquejatFins: true },
    });
    if (!cur) return { ok: false, status: 404, body: { error: "Fitxer no trobat", code: "NOT_FOUND" } };

    const changed =
      !!opts.baseUpdatedAt && opts.baseUpdatedAt.getTime() !== cur.updatedAt.getTime()
        ? await contentChangedSince(nodeId, opts.baseUpdatedAt)
        : false;
    const d = decideContentSave({
      lock: cur,
      userId,
      now,
      forcar: opts.forcar,
      baseUpdatedAt: opts.baseUpdatedAt,
      currentUpdatedAt: cur.updatedAt,
      contentChangedSinceBase: changed,
    });
    if (!d.ok) {
      if (d.status === 409) {
        return {
          ok: false,
          status: 409,
          body: {
            error: "El document ha canviat des que el vas obrir",
            code: "CONFLICT",
            actual: cur.updatedAt.toISOString(),
            per: await lastContentEditor(nodeId),
          },
        };
      }
      if (d.reason === "LOCKED") {
        const holder = await userName(cur.bloquejatPerId!);
        return {
          ok: false,
          status: 423,
          body: {
            error: `${holder.nom} està editant aquest document`,
            code: "LOCKED",
            bloquejatPer: holder,
            fins: cur.bloquejatFins!.toISOString(),
          },
        };
      }
      return {
        ok: false,
        status: 423,
        body: { error: "Cal tenir el document obert en edició per sobreescriure'l", code: "LOCK_REQUIRED" },
      };
    }

    // Estrictament posterior a l'actual (i a la base) perquè la versió compti com a canvi
    const claimedAt = new Date(Math.max(now.getTime(), cur.updatedAt.getTime() + 1));
    const lockWhere: Prisma.DriveNodeWhereInput = opts.forcar
      ? { bloquejatPerId: userId, bloquejatFins: { gt: now } }
      : {
          OR: [
            { bloquejatPerId: null },
            { bloquejatFins: null },
            { bloquejatFins: { lte: now } },
            { bloquejatPerId: userId },
          ],
        };
    try {
      const claimed = await prisma.$transaction(async (tx) => {
        const r = await tx.driveNode.updateMany({
          where: { id: nodeId, updatedAt: cur.updatedAt, ...lockWhere },
          data: { updatedAt: claimedAt },
        });
        if (r.count === 0) return false;
        if (version) {
          await tx.driveVersion.create({
            data: { nodeId, ...version, creatPer: userId, createdAt: claimedAt },
          });
        }
        return true;
      });
      if (claimed) return { ok: true, claimedAt, versionCreated: !!version };
    } catch (err) {
      // P.ex. número de versió duplicat: es desa igualment, sense versió (com abans)
      if (!version) throw err;
      console.warn("[drive-lock] No s'ha pogut crear la versió en reclamar el desat", nodeId, err);
      version = null;
    }
  }
  const cur = await prisma.driveNode.findUnique({ where: { id: nodeId }, select: { updatedAt: true } });
  return {
    ok: false,
    status: 409,
    body: {
      error: "El document ha canviat des que el vas obrir",
      code: "CONFLICT",
      actual: cur?.updatedAt.toISOString() ?? null,
      per: await lastContentEditor(nodeId),
    },
  };
}

export type { DriveLockState };
