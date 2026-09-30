/**
 * Enviament de correu via Resend (API HTTPS, no SMTP) — actualment només per
 * al restabliment de contrasenya. Es va triar per sobre de SMTP directe perquè
 * alguns hostings (p. ex. Nominalia/AuthSMTP) restringeixen l'autenticació SMTP
 * a les IPs de la seva pròpia infraestructura, cosa que bloqueja l'enviament
 * des d'un NAS/servidor propi encara que les credencials siguin correctes.
 *
 * Configuració opcional via RESEND_API_KEY/MAIL_FROM; si no hi és, es registra
 * un avís i no s'envia res (mateix criteri que la resta de serveis externs
 * opcionals de l'app).
 */

import { logger } from "./logger";

export function isMailerConfigured(): boolean {
  return !!process.env.RESEND_API_KEY;
}

export async function sendMail(opts: { to: string; subject: string; html: string; text: string }): Promise<boolean> {
  if (!isMailerConfigured()) {
    logger.warn({ to: opts.to }, "[mailer] RESEND_API_KEY no configurat — correu no enviat");
    return false;
  }
  try {
    const { Resend } = await import("resend");
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: process.env.MAIL_FROM || "Clio <no-reply@clio.local>",
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
    });
    if (error) {
      logger.error({ err: error, to: opts.to }, "[mailer] Error enviant correu (Resend)");
      return false;
    }
    return true;
  } catch (e) {
    logger.error({ err: String(e), to: opts.to }, "[mailer] Error enviant correu");
    return false;
  }
}

/** Escapa text per inserir-lo a l'HTML del correu (el nom el tria qui crea el compte). */
function escapaHtml(v: string): string {
  return v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export async function sendPasswordResetEmail(to: string, name: string, resetUrl: string): Promise<boolean> {
  const text = `Hola ${name},\n\nHas demanat restablir la contrasenya del teu compte a Clio. Fes servir aquest enllaç (vàlid durant 1 hora):\n\n${resetUrl}\n\nSi no ho has demanat tu, pots ignorar aquest correu.`;
  const html = `
    <p>Hola ${escapaHtml(name)},</p>
    <p>Has demanat restablir la contrasenya del teu compte a Clio. Fes servir aquest enllaç (vàlid durant 1 hora):</p>
    <p><a href="${escapaHtml(resetUrl)}">${escapaHtml(resetUrl)}</a></p>
    <p>Si no ho has demanat tu, pots ignorar aquest correu.</p>
  `.trim();
  return sendMail({ to, subject: "Restabliment de contrasenya — Clio", html, text });
}
