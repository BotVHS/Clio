/**
 * Bloqueig d'edició i detecció de conflictes en desar documents del Drive.
 * Lògica PURA (sense BD) i testejada: vegeu lib/drive-lock.ts per a la part amb BD.
 *
 * - Un node té un bloqueig viu si `bloquejatPerId` i `bloquejatFins > ara`.
 * - Un bloqueig caducat equival a no tenir-ne (no cal netejar-lo).
 * - L'editor l'adquireix en obrir-se i el renova cada 60 s (TTL de 2 minuts).
 */

/** Durada del bloqueig: si el navegador deixa de fer heartbeat, caduca sol. */
export const DRIVE_LOCK_TTL_MS = 2 * 60 * 1000;

export interface DriveLockState {
  bloquejatPerId: string | null;
  bloquejatFins: Date | null;
}

/** El bloqueig és viu (algú el té i no ha caducat). */
export function isLockLive(lock: DriveLockState, now: Date): boolean {
  return !!lock.bloquejatPerId && !!lock.bloquejatFins && lock.bloquejatFins.getTime() > now.getTime();
}

/** Un ALTRE usuari té un bloqueig viu sobre el node. */
export function isLockedByOther(lock: DriveLockState, userId: string, now: Date): boolean {
  return isLockLive(lock, now) && lock.bloquejatPerId !== userId;
}

/** L'usuari té un bloqueig viu sobre el node. */
export function holdsLock(lock: DriveLockState, userId: string, now: Date): boolean {
  return isLockLive(lock, now) && lock.bloquejatPerId === userId;
}

export type LockAcquireDecision =
  | { action: "acquire"; fins: Date }
  | { action: "blocked"; holderId: string; fins: Date };

/**
 * Decideix si l'usuari pot adquirir/renovar el bloqueig. La BD aplica la mateixa
 * condició en un UPDATE condicional (atòmic); això serveix per explicar-ne el resultat.
 */
export function decideLockAcquire(
  lock: DriveLockState,
  userId: string,
  opts: { isAdmin?: boolean; forcar?: boolean; now: Date; ttlMs?: number }
): LockAcquireDecision {
  const fins = new Date(opts.now.getTime() + (opts.ttlMs ?? DRIVE_LOCK_TTL_MS));
  if (isLockedByOther(lock, userId, opts.now) && !(opts.isAdmin && opts.forcar)) {
    return { action: "blocked", holderId: lock.bloquejatPerId!, fins: lock.bloquejatFins! };
  }
  return { action: "acquire", fins };
}

/** Pot alliberar el bloqueig qui el té o un administrador (un de caducat no cal alliberar-lo). */
export function canReleaseLock(lock: DriveLockState, userId: string, isAdmin: boolean): boolean {
  if (!lock.bloquejatPerId) return false;
  return lock.bloquejatPerId === userId || isAdmin;
}

export type ContentSaveDecision =
  | { ok: true }
  | { ok: false; status: 423; reason: "LOCKED" | "LOCK_REQUIRED" }
  | { ok: false; status: 409; reason: "CONFLICT" };

/**
 * Decideix si un desat de contingut es pot aplicar.
 *  - Algú altre edita el document (bloqueig viu) → 423.
 *  - `forcar` (Sobreescriure després d'un conflicte): només per a qui té el bloqueig → 423 si no.
 *  - `baseUpdatedAt` (versió que l'editor va carregar): si el contingut ha canviat
 *    des d'aleshores → 409. Sense `baseUpdatedAt` (clients antics) no es comprova.
 *
 * `contentChangedSinceBase`: el node té `updatedAt` diferent de la base I hi ha
 * hagut un canvi de CONTINGUT (una versió nova) posterior. Els canvis de metadades
 * (processament IA, renomenar…) també toquen `updatedAt` però no són conflicte.
 */
export function decideContentSave(input: {
  lock: DriveLockState;
  userId: string;
  now: Date;
  forcar?: boolean;
  baseUpdatedAt: Date | null;
  currentUpdatedAt: Date;
  contentChangedSinceBase: boolean;
}): ContentSaveDecision {
  if (isLockedByOther(input.lock, input.userId, input.now)) return { ok: false, status: 423, reason: "LOCKED" };
  if (input.forcar) {
    return holdsLock(input.lock, input.userId, input.now)
      ? { ok: true }
      : { ok: false, status: 423, reason: "LOCK_REQUIRED" };
  }
  if (
    input.baseUpdatedAt &&
    input.baseUpdatedAt.getTime() !== input.currentUpdatedAt.getTime() &&
    input.contentChangedSinceBase
  ) {
    return { ok: false, status: 409, reason: "CONFLICT" };
  }
  return { ok: true };
}

/** Data ISO vàlida → Date; qualsevol altra cosa → null. */
export function parseIsoDate(v: unknown): Date | null {
  if (typeof v !== "string" || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}
