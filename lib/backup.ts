/**
 * Còpies de seguretat automatitzades i verificades — ISO/IEC 27001:2022 A.8.13.
 *
 * Flux:
 *  - runBackup(): `pg_dump -Fc` (format personalitzat, comprimit) xifrat amb
 *    AES-256-GCM (mateixa ENCRYPTION_KEY que lib/file-encryption.ts) i desat a
 *    BACKUP_DIR. Format del fitxer: IV (12 bytes) + text xifrat + authTag (16 bytes).
 *  - verifyBackup(): desxifra i executa `pg_restore --list` — no toca cap base
 *    de dades, només confirma que l'arxiu és llegible i llista les taules.
 *  - runRestoreDrill(): un cop al mes, restaura de veritat a una BD temporal
 *    (createdb/pg_restore/dropdb) i fa una consulta de sanitat — la única forma
 *    real de saber que un backup "funciona".
 *  - pruneOldBackups(): esborra els fitxers més antics que BACKUP_RETENTION_DAYS.
 *
 * Nota: implementació basada en buffers sencers en memòria (no streaming) —
 * suficient per a la mida de BD esperada d'aquest desplegament. Si la BD creix
 * molt, caldria passar a pipeline de streams.
 */

import { execFile } from "child_process";
import { promisify } from "util";
import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import os from "os";

const execFileAsync = promisify(execFile);
const MAX_BUFFER = 1024 * 1024 * 1024; // 1 GB

function getMasterKey(): Buffer {
  const key = process.env.ENCRYPTION_KEY;
  if (!key || key.length !== 64) {
    throw new Error("ENCRYPTION_KEY not set or invalid (cal openssl rand -hex 32)");
  }
  return Buffer.from(key, "hex");
}

function getBackupDir(): string {
  return process.env.BACKUP_DIR || path.join(process.env.DRIVE_ROOT_PATH || "./drive-storage", "..", "backups");
}

function getRetentionDays(): number {
  return Math.max(1, parseInt(process.env.BACKUP_RETENTION_DAYS || "14", 10) || 14);
}

function encryptBuffer(plain: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getMasterKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, encrypted, authTag]);
}

function decryptBuffer(data: Buffer): Buffer {
  const iv = data.subarray(0, 12);
  const authTag = data.subarray(data.length - 16);
  const encrypted = data.subarray(12, data.length - 16);
  const decipher = crypto.createDecipheriv("aes-256-gcm", getMasterKey(), iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

function timestampSlug(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
}

export interface BackupResult {
  ok: boolean;
  filePath?: string;
  sizeBytes?: number;
  durationMs: number;
  verified?: boolean;
  error?: string;
}

/** Fa el dump de PostgreSQL, el xifra i el desa a BACKUP_DIR. No verifica — vegeu verifyBackup(). */
export async function runBackup(): Promise<BackupResult> {
  const started = Date.now();
  try {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL no configurada");

    const { stdout } = await execFileAsync(
      "pg_dump",
      ["-Fc", "--no-owner", "--no-privileges", databaseUrl],
      { maxBuffer: MAX_BUFFER, encoding: "buffer" }
    );

    const encrypted = encryptBuffer(stdout as unknown as Buffer);

    const dir = getBackupDir();
    await fs.mkdir(dir, { recursive: true });
    const filePath = path.join(dir, `clio_${timestampSlug()}.dump.enc`);
    await fs.writeFile(filePath, encrypted);

    return { ok: true, filePath, sizeBytes: encrypted.length, durationMs: Date.now() - started };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), durationMs: Date.now() - started };
  }
}

/** Desxifra i valida amb `pg_restore --list` (no toca cap base de dades). */
export async function verifyBackup(filePath: string): Promise<{ ok: boolean; tableCount?: number; error?: string }> {
  const tmpFile = path.join(os.tmpdir(), `clio-verify-${crypto.randomBytes(6).toString("hex")}.dump`);
  try {
    const encrypted = await fs.readFile(filePath);
    const plain = decryptBuffer(encrypted);
    await fs.writeFile(tmpFile, plain);

    const { stdout } = await execFileAsync("pg_restore", ["--list", tmpFile], { maxBuffer: MAX_BUFFER });
    const tableCount = (stdout.match(/TABLE DATA/g) ?? []).length;
    return { ok: true, tableCount };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    await fs.unlink(tmpFile).catch(() => null);
  }
}

/** Esborra backups més antics que BACKUP_RETENTION_DAYS. Retorna quants n'ha eliminat. */
export async function pruneOldBackups(): Promise<number> {
  const dir = getBackupDir();
  const cutoff = Date.now() - getRetentionDays() * 24 * 60 * 60 * 1000;
  let deleted = 0;
  try {
    const files = await fs.readdir(dir);
    for (const file of files) {
      if (!file.endsWith(".dump.enc")) continue;
      const full = path.join(dir, file);
      const stat = await fs.stat(full);
      if (stat.mtimeMs < cutoff) {
        await fs.unlink(full).catch(() => null);
        deleted++;
      }
    }
  } catch {
    // directori inexistent — res a netejar
  }
  return deleted;
}

/** Retorna el backup xifrat més recent, o null si no n'hi ha cap. */
async function findLatestBackup(): Promise<string | null> {
  const dir = getBackupDir();
  try {
    const files = (await fs.readdir(dir)).filter((f) => f.endsWith(".dump.enc")).sort();
    if (files.length === 0) return null;
    return path.join(dir, files[files.length - 1]);
  } catch {
    return null;
  }
}

/**
 * Restauració real a una base de dades temporal (createdb → pg_restore → consulta
 * de sanitat → dropdb, sempre netejant al finally). És l'única prova que demostra
 * que un backup és de veritat restaurable, no només "llegible".
 */
export async function runRestoreDrill(): Promise<{ ok: boolean; userCount?: number; error?: string }> {
  const latest = await findLatestBackup();
  if (!latest) return { ok: false, error: "No hi ha cap backup per provar" };

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return { ok: false, error: "DATABASE_URL no configurada" };

  const adminUrl = new URL(databaseUrl);
  const scratchName = `clio_restore_drill_${Date.now()}`;
  const scratchUrl = new URL(databaseUrl);
  scratchUrl.pathname = `/${scratchName}`;

  const tmpFile = path.join(os.tmpdir(), `clio-drill-${crypto.randomBytes(6).toString("hex")}.dump`);
  let created = false;
  try {
    const encrypted = await fs.readFile(latest);
    const plain = decryptBuffer(encrypted);
    await fs.writeFile(tmpFile, plain);

    await execFileAsync("psql", [adminUrl.toString(), "-c", `CREATE DATABASE "${scratchName}"`]);
    created = true;

    await execFileAsync("pg_restore", ["--no-owner", "--no-privileges", "-d", scratchUrl.toString(), tmpFile], {
      maxBuffer: MAX_BUFFER,
    });

    const { stdout } = await execFileAsync("psql", [
      scratchUrl.toString(), "-t", "-c", `SELECT count(*) FROM "User"`,
    ]);
    const userCount = parseInt(stdout.trim(), 10);
    if (Number.isNaN(userCount)) throw new Error("Consulta de sanitat sense resultat numèric");

    return { ok: true, userCount };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    await fs.unlink(tmpFile).catch(() => null);
    if (created) {
      await execFileAsync("psql", [adminUrl.toString(), "-c", `DROP DATABASE IF EXISTS "${scratchName}"`]).catch(() => null);
    }
  }
}
