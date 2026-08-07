/**
 * Tiquet de login de curta durada per al segon pas del flux de 2FA.
 *
 * Evita haver de reenviar la contrasenya al segon pas (codi TOTP / passkey):
 * `POST /api/auth/2fa/precheck` valida contrasenya + bloqueig i, si l'usuari té
 * 2FA activat, emet un tiquet signat (HMAC-SHA256 amb ENCRYPTION_KEY, mateix
 * patró que lib/audit-log-integrity.ts) que `authorize()` a lib/auth.ts
 * verifica en lloc de tornar a comprovar la contrasenya.
 *
 * Un sol ús, caduca als 2 minuts. El registre de tiquets consumits viu en
 * memòria (suficient per a una instància, mateix patró que lib/rate-limit.ts).
 */

import crypto from "crypto";

const TICKET_TTL_MS = 2 * 60 * 1000;

function getKey(): Buffer {
  const key = process.env.ENCRYPTION_KEY;
  if (!key || key.length !== 64) {
    throw new Error("ENCRYPTION_KEY not set or invalid (cal openssl rand -hex 32)");
  }
  return Buffer.from(key, "hex");
}

// Tiquets ja consumits (o invalidats) — evita reutilitzar-ne un de robat/interceptat.
const consumed = new Map<string, number>(); // ticket -> expiresAt (ms)

let cleanupTimer: NodeJS.Timeout | null = null;
function ensureCleanup(): void {
  if (cleanupTimer) return;
  cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [t, exp] of Array.from(consumed.entries())) {
      if (exp < now) consumed.delete(t);
    }
  }, 60_000);
  cleanupTimer.unref?.();
}

/** Crea un tiquet signat per a `userId`, vàlid durant 2 minuts. */
export function createLoginTicket(userId: string): string {
  ensureCleanup();
  const expiresAt = Date.now() + TICKET_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp: expiresAt })).toString("base64url");
  const hmac = crypto.createHmac("sha256", getKey()).update(payload).digest("base64url");
  return `${payload}.${hmac}`;
}

export interface TicketVerification {
  valid: boolean;
  userId?: string;
  reason?: "MALFORMED" | "BAD_SIGNATURE" | "EXPIRED" | "ALREADY_USED";
}

/** Verifica signatura + caducitat sense marcar-lo com a consumit (per a l'endpoint d'opcions WebAuthn). */
export function peekLoginTicket(ticket: string): TicketVerification {
  ensureCleanup();
  const parts = ticket.split(".");
  if (parts.length !== 2) return { valid: false, reason: "MALFORMED" };
  const [payload, signature] = parts;

  let expected: string;
  try {
    expected = crypto.createHmac("sha256", getKey()).update(payload).digest("base64url");
  } catch {
    return { valid: false, reason: "MALFORMED" };
  }

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: "BAD_SIGNATURE" };
  }

  let parsed: { uid?: string; exp?: number };
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return { valid: false, reason: "MALFORMED" };
  }
  if (!parsed.uid || typeof parsed.exp !== "number") return { valid: false, reason: "MALFORMED" };
  if (Date.now() > parsed.exp) return { valid: false, reason: "EXPIRED" };
  if (consumed.has(ticket)) return { valid: false, reason: "ALREADY_USED" };

  return { valid: true, userId: parsed.uid };
}

/**
 * Verifica un tiquet i, si és vàlid, el marca com a consumit (un sol ús).
 * No l'esborra del mapa `consumed` fins que expira, per detectar reintents.
 */
export function verifyAndConsumeLoginTicket(ticket: string): TicketVerification {
  const result = peekLoginTicket(ticket);
  if (!result.valid) return result;
  consumed.set(ticket, Date.now() + TICKET_TTL_MS);
  return result;
}
