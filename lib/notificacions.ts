/**
 * Notificacions per usuari (campana de la capçalera). NOMÉS servidor.
 *
 * A diferència del model Alert (difusió de l'admin a molts usuaris), cada fila
 * de Notificacio té un sol destinatari. Els disparadors del Drive són a
 * lib/notificacions-drive.ts.
 *
 * Ús:
 *   await notify([ownerId], { tipus: "DRIVE_COMENTARI", titol: "…", url: "/arxius?obrir=…", actorId: session.user.id });
 *
 * notify() no llança mai: una notificació perduda no ha de trencar l'operació
 * que la dispara.
 */

import type { NotificacioTipus, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { isMailerConfigured, sendMail } from "./mailer";

export interface NotificacioPayload {
  tipus: NotificacioTipus;
  titol: string;
  cos?: string | null;
  /** Ruta interna (ha de començar per "/"; les absolutes es descarten). */
  url?: string | null;
  entitatId?: string | null;
  /** Qui ha provocat la notificació: mai no es notifica a si mateix. */
  actorId?: string | null;
}

export const TITOL_MAX = 200;
export const COS_MAX = 500;
/** Límit de destinataris per crida (p. ex. un grup enorme). */
export const MAX_DESTINATARIS = 500;

function clip(s: string | null | undefined, max: number): string | null {
  if (s == null) return null;
  const t = s.replace(/\s+/g, " ").trim();
  if (!t) return null;
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** Només rutes internes: evita redireccions obertes des de la campana. */
export function safeInternalUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== "string") return null;
  if (!url.startsWith("/") || url.startsWith("//") || url.startsWith("/\\")) return null;
  return url.slice(0, 1000);
}

/**
 * Files a crear (pur, testejat): destinataris sense repetir, sense buits i
 * sense l'actor; textos retallats i URL validada.
 */
export function buildNotificacioRows(
  userIds: ReadonlyArray<string | null | undefined>,
  payload: NotificacioPayload
): Prisma.NotificacioCreateManyInput[] {
  const titol = clip(payload.titol, TITOL_MAX);
  if (!titol) return [];
  const actorId = payload.actorId ?? null;
  const unique = Array.from(
    new Set(userIds.filter((u): u is string => typeof u === "string" && u.length > 0 && u !== actorId))
  ).slice(0, MAX_DESTINATARIS);
  const cos = clip(payload.cos, COS_MAX);
  const url = safeInternalUrl(payload.url);
  return unique.map((userId) => ({
    userId,
    tipus: payload.tipus,
    titol,
    cos,
    url,
    entitatId: payload.entitatId ?? null,
    actorId,
  }));
}

/**
 * Crea una notificació per a cada destinatari (una sola createMany).
 * Retorna quantes se n'han creat (0 si hi ha hagut un error).
 */
export async function notify(
  userIds: ReadonlyArray<string | null | undefined>,
  payload: NotificacioPayload
): Promise<number> {
  const rows = buildNotificacioRows(userIds, payload);
  if (!rows.length) return 0;
  try {
    const res = await prisma.notificacio.createMany({ data: rows });
    scheduleEmailDigest(rows.map((r) => r.userId));
    return res.count;
  } catch (err) {
    logger.error({ err: String(err), tipus: payload.tipus }, "[notificacions] Error creant notificacions");
    return 0;
  }
}

// ─── Resum per correu (opcional) ──────────────────────────────────────────────
// Desactivat per defecte. S'activa amb NOTIFICACIONS_EMAIL_DIGEST=1 i només si
// el mailer (Resend) està configurat. Agrupa les notificacions d'un usuari
// durant NOTIFICACIONS_EMAIL_DIGEST_MIN minuts (15 per defecte) i n'envia un
// sol correu amb les que encara no ha llegit. En memòria (un sol procés), com
// lib/rate-limit.ts: si el servidor es reinicia, es perd el resum pendent.

const pendingDigests = new Map<string, { since: Date; timer: ReturnType<typeof setTimeout> }>();

export function isEmailDigestEnabled(): boolean {
  const flag = process.env.NOTIFICACIONS_EMAIL_DIGEST;
  return (flag === "1" || flag === "true") && isMailerConfigured();
}

function digestDelayMs(): number {
  const min = Number(process.env.NOTIFICACIONS_EMAIL_DIGEST_MIN);
  return (Number.isFinite(min) && min > 0 ? Math.min(min, 24 * 60) : 15) * 60_000;
}

function scheduleEmailDigest(userIds: readonly string[]): void {
  if (!isEmailDigestEnabled()) return;
  for (const userId of userIds) {
    if (pendingDigests.has(userId)) continue;
    const since = new Date(Date.now() - 1000);
    const timer = setTimeout(() => {
      pendingDigests.delete(userId);
      sendEmailDigest(userId, since).catch(() => null);
    }, digestDelayMs());
    // No retenir el procés viu només per un resum pendent
    (timer as { unref?: () => void }).unref?.();
    pendingDigests.set(userId, { since, timer });
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

async function sendEmailDigest(userId: string, since: Date): Promise<void> {
  const [user, items] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true, active: true } }),
    prisma.notificacio.findMany({
      where: { userId, llegida: false, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { titol: true, cos: true, url: true },
    }),
  ]);
  if (!user?.active || !items.length) return;
  const base = (process.env.NEXTAUTH_URL || process.env.AUTH_URL || "").replace(/\/$/, "");
  const link = (u: string | null) => (u && base ? `${base}${u}` : null);
  const text =
    `Hola ${user.name},\n\nTens ${items.length} notificacions noves a Clio:\n\n` +
    items.map((n) => `• ${n.titol}${n.cos ? ` — ${n.cos}` : ""}${link(n.url) ? `\n  ${link(n.url)}` : ""}`).join("\n") +
    "\n";
  const html =
    `<p>Hola ${escapeHtml(user.name)},</p><p>Tens ${items.length} notificacions noves a Clio:</p><ul>` +
    items
      .map((n) => {
        const href = link(n.url);
        const titol = escapeHtml(n.titol);
        return `<li>${href ? `<a href="${escapeHtml(href)}">${titol}</a>` : titol}${n.cos ? ` — ${escapeHtml(n.cos)}` : ""}</li>`;
      })
      .join("") +
    "</ul>";
  await sendMail({ to: user.email, subject: `Clio — ${items.length} notificacions noves`, html, text });
}
