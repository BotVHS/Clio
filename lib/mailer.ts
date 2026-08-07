/**
 * Enviament de correu (SMTP) — actualment només per al restabliment de
 * contrasenya. Configuració opcional via SMTP_HOST/SMTP_PORT/SMTP_USER/
 * SMTP_PASS/SMTP_FROM; si no hi és, es registra un avís i no s'envia res
 * (mateix criteri que la resta de serveis externs opcionals de l'app).
 */

import { logger } from "./logger";

export function isMailerConfigured(): boolean {
  return !!process.env.SMTP_HOST;
}

async function getTransport() {
  const nodemailer = await import("nodemailer");
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT || "587", 10),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
}

export async function sendMail(opts: { to: string; subject: string; html: string; text: string }): Promise<boolean> {
  if (!isMailerConfigured()) {
    logger.warn({ to: opts.to }, "[mailer] SMTP_HOST no configurat — correu no enviat");
    return false;
  }
  try {
    const transport = await getTransport();
    await transport.sendMail({
      from: process.env.SMTP_FROM || "Clio <no-reply@clio.local>",
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
    });
    return true;
  } catch (e) {
    logger.error({ err: String(e), to: opts.to }, "[mailer] Error enviant correu");
    return false;
  }
}

export async function sendPasswordResetEmail(to: string, name: string, resetUrl: string): Promise<boolean> {
  const text = `Hola ${name},\n\nHas demanat restablir la contrasenya del teu compte a Clio. Fes servir aquest enllaç (vàlid durant 1 hora):\n\n${resetUrl}\n\nSi no ho has demanat tu, pots ignorar aquest correu.`;
  const html = `
    <p>Hola ${name},</p>
    <p>Has demanat restablir la contrasenya del teu compte a Clio. Fes servir aquest enllaç (vàlid durant 1 hora):</p>
    <p><a href="${resetUrl}">${resetUrl}</a></p>
    <p>Si no ho has demanat tu, pots ignorar aquest correu.</p>
  `.trim();
  return sendMail({ to, subject: "Restabliment de contrasenya — Clio", html, text });
}
