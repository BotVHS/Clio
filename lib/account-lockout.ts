/**
 * Bloqueig de comptes per intents fallits — ISO/IEC 27001:2022 A.8.5
 * (autenticació segura) i A.5.17 (informació d'autenticació).
 *
 * A diferència del rate limiting (que només frena la cadència), aquí es bloqueja
 * el compte durant un període després de N intents fallits consecutius, i el fet
 * queda registrat a l'auditoria per poder-lo investigar.
 *
 * Estat en memòria: suficient per a una instància única. En desplegaments
 * multi-instància caldria moure'l a Redis o a una taula dedicada.
 */

import { audit } from "./audit-logger";

const MAX_FAILED_ATTEMPTS = Math.max(
  3,
  parseInt(process.env.AUTH_MAX_FAILED_ATTEMPTS || "5", 10) || 5
);
const LOCKOUT_MINUTES = Math.max(
  1,
  parseInt(process.env.AUTH_LOCKOUT_MINUTES || "15", 10) || 15
);
const LOCKOUT_MS = LOCKOUT_MINUTES * 60 * 1000;
/** Finestra en què s'acumulen els intents fallits. */
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

interface AttemptRecord {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number | null;
}

const attempts = new Map<string, AttemptRecord>();

/** Neteja periòdica per evitar creixement il·limitat del mapa. */
let cleanupTimer: NodeJS.Timeout | null = null;
function ensureCleanup(): void {
  if (cleanupTimer) return;
  cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, rec] of Array.from(attempts.entries())) {
      const expired =
        (rec.lockedUntil === null || rec.lockedUntil < now) &&
        now - rec.firstFailureAt > ATTEMPT_WINDOW_MS;
      if (expired) attempts.delete(key);
    }
  }, 5 * 60 * 1000);
  cleanupTimer.unref?.();
}

function keyFor(email: string): string {
  return email.toLowerCase().trim();
}

export interface LockoutStatus {
  locked: boolean;
  /** Segons que falten per al desbloqueig (0 si no està bloquejat). */
  retryAfterSeconds: number;
}

/** Comprova si un compte està bloquejat ara mateix. */
export function isLockedOut(email: string): LockoutStatus {
  ensureCleanup();
  const rec = attempts.get(keyFor(email));
  if (!rec?.lockedUntil) return { locked: false, retryAfterSeconds: 0 };

  const now = Date.now();
  if (rec.lockedUntil <= now) {
    // El bloqueig ha caducat: es reinicia el comptador
    attempts.delete(keyFor(email));
    return { locked: false, retryAfterSeconds: 0 };
  }
  return {
    locked: true,
    retryAfterSeconds: Math.ceil((rec.lockedUntil - now) / 1000),
  };
}

/**
 * Registra un intent fallit. Si s'assoleix el llindar, bloqueja el compte i
 * emet un event d'auditoria de severitat CRITICAL.
 */
export async function registerFailedAttempt(
  email: string,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {}
): Promise<LockoutStatus> {
  ensureCleanup();
  const key = keyFor(email);
  const now = Date.now();
  const rec = attempts.get(key);

  if (!rec || now - rec.firstFailureAt > ATTEMPT_WINDOW_MS) {
    attempts.set(key, { failures: 1, firstFailureAt: now, lockedUntil: null });
    return { locked: false, retryAfterSeconds: 0 };
  }

  rec.failures += 1;

  if (rec.failures >= MAX_FAILED_ATTEMPTS && !rec.lockedUntil) {
    rec.lockedUntil = now + LOCKOUT_MS;
    await audit({
      userEmail: email,
      action: "ACCOUNT_LOCKED",
      resource: "User",
      details: {
        failures: rec.failures,
        lockoutMinutes: LOCKOUT_MINUTES,
        reason: "Nombre màxim d'intents d'inici de sessió fallits",
      },
      outcome: "FAILURE",
      severity: "CRITICAL",
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
    }).catch(() => null);
    return { locked: true, retryAfterSeconds: Math.ceil(LOCKOUT_MS / 1000) };
  }

  return isLockedOut(email);
}

/** Neteja el comptador després d'un inici de sessió correcte. */
export function clearFailedAttempts(email: string): void {
  attempts.delete(keyFor(email));
}

/** Desbloqueja manualment un compte (acció d'administrador). */
export async function unlockAccount(
  email: string,
  actor: { userId?: string | null; userEmail?: string | null } = {}
): Promise<void> {
  attempts.delete(keyFor(email));
  await audit({
    userId: actor.userId ?? null,
    userEmail: actor.userEmail ?? null,
    action: "ACCOUNT_UNLOCKED",
    resource: "User",
    details: { targetEmail: email },
    outcome: "SUCCESS",
    severity: "WARN",
  }).catch(() => null);
}

export const LOCKOUT_CONFIG = {
  maxFailedAttempts: MAX_FAILED_ATTEMPTS,
  lockoutMinutes: LOCKOUT_MINUTES,
};
