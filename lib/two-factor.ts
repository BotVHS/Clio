/**
 * TOTP + codis de recuperació — ISO/IEC 27001:2022 A.8.5 (autenticació segura).
 *
 * El secret TOTP es desa xifrat (AES-256-GCM, lib/database-encryption.ts) i
 * només es desxifra en memòria en el moment de generar/verificar un codi.
 * Els codis de recuperació es desen com a hash bcrypt, mai en clar.
 */

import { hash as bcryptHash, compare as bcryptCompare } from "bcryptjs";
import crypto from "crypto";
import { prisma } from "./prisma";
import { encryptField, decryptField } from "./database-encryption";

const ISSUER = "Clio";
const BACKUP_CODE_COUNT = 10;

/** Genera un secret TOTP nou (base32, 20 bytes) i la seva forma otpauth:// per al QR. */
export async function generateTotpSecret(accountLabel: string): Promise<{ secretBase32: string; otpauthUrl: string }> {
  const { TOTP, Secret } = await import("otpauth");
  const secret = new Secret({ size: 20 });
  const totp = new TOTP({
    issuer: ISSUER,
    label: accountLabel,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret,
  });
  return { secretBase32: secret.base32, otpauthUrl: totp.toString() };
}

/** Verifica un codi TOTP de 6 dígits contra un secret en base32, amb finestra de ±1 pas (30s). */
export async function verifyTotpCode(secretBase32: string, code: string): Promise<boolean> {
  if (!/^\d{6}$/.test(code.trim())) return false;
  const { TOTP, Secret } = await import("otpauth");
  const totp = new TOTP({
    issuer: ISSUER,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secretBase32),
  });
  const delta = totp.validate({ token: code.trim(), window: 1 });
  return delta !== null;
}

export function encryptTotpSecret(secretBase32: string): string {
  return encryptField(secretBase32, "totpSecret");
}

export function decryptTotpSecret(encrypted: string): string {
  return decryptField(encrypted, "totpSecret");
}

/** Genera N codis de recuperació en clar (per mostrar un cop) + els seus hashos bcrypt (per desar). */
export async function generateBackupCodes(count = BACKUP_CODE_COUNT): Promise<{ plain: string[]; hashes: string[] }> {
  const plain: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(5).toString("hex").toUpperCase(); // 10 hex chars
    plain.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  const hashes = await Promise.all(plain.map((c) => bcryptHash(c, 10)));
  return { plain, hashes };
}

/**
 * Recalcula i desa `User.twoFactorEnabled` a partir de l'estat real de les
 * credencials (TOTP confirmat i/o almenys una passkey). Cal cridar-la després
 * de qualsevol canvi (confirmar TOTP, afegir/eliminar passkey, desactivar TOTP).
 */
export async function refreshTwoFactorEnabled(userId: string): Promise<boolean> {
  const count = await prisma.twoFactorCredential.count({
    where: { userId, OR: [{ type: "TOTP", confirmed: true }, { type: "WEBAUTHN" }] },
  });
  const enabled = count > 0;
  await prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: enabled } });
  return enabled;
}

/**
 * Intenta consumir un codi de recuperació no usat de l'usuari. Retorna true si
 * n'hi havia un vàlid (i el marca com a usat — un sol ús per codi).
 */
export async function consumeBackupCode(userId: string, code: string): Promise<boolean> {
  const normalized = code.trim().toUpperCase();
  const candidates = await prisma.twoFactorBackupCode.findMany({
    where: { userId, usedAt: null },
    select: { id: true, codeHash: true },
  });
  for (const c of candidates) {
    if (await bcryptCompare(normalized, c.codeHash)) {
      await prisma.twoFactorBackupCode.update({ where: { id: c.id }, data: { usedAt: new Date() } });
      return true;
    }
  }
  return false;
}
