/**
 * Còpies de seguretat automatitzades i verificades — ISO/IEC 27001:2022 A.8.13.
 *
 * Flux:
 *  - runBackup(): `pg_dump -Fc` (format personalitzat, comprimit) xifrat amb
 *    AES-256-GCM (mateixa ENCRYPTION_KEY que lib/file-encryption.ts) i desat a
 *    BACKUP_DIR, més una còpia a cada directori de BACKUP_MIRROR_DIRS (p. ex. el
 *    disc USB). Format del fitxer: IV (12 bytes) + text xifrat + authTag (16 bytes).
 *  - verifyBackup(): desxifra i executa `pg_restore --list` — no toca cap base
 *    de dades, només confirma que l'arxiu és llegible i llista les taules.
 *  - runRestoreDrill(): un cop al mes, restaura de veritat a una BD temporal
 *    (createdb/pg_restore/dropdb) i fa una consulta de sanitat — la única forma
 *    real de saber que un backup "funciona".
 *  - promoteMonthlyIfDue(): guarda una còpia "mensual" d'un backup verificat
 *    quan la darrera mensual té 30 dies o més (n'hi ha sempre una d'un mes).
 *  - pruneOldBackups(): esborra els diaris de més de BACKUP_RETENTION_DAYS (7) i
 *    les mensuals de més de BACKUP_MONTHLY_RETENTION_DAYS (31), a tots els directoris.
 *  - restoreBackup(): importa un backup a la base de dades en ús (amb un backup
 *    de seguretat previ i en una sola transacció).
 *
 * Tot va en streaming (pg_dump → xifratge → disc i a l'inrevés): la BD pot fer
 * més d'1 GB i carregar-la sencera en memòria feia petar el `maxBuffer`.
 */

import { spawn } from "child_process";
import crypto from "crypto";
import fs from "fs/promises";
import { createReadStream, createWriteStream } from "fs";
import { pipeline } from "stream/promises";
import path from "path";

const IV_LEN = 12;
const TAG_LEN = 16;
const DAY_MS = 24 * 60 * 60 * 1000;
const STDERR_CAP = 64 * 1024;

/** Noms vàlids dels fitxers de backup (també serveix de llista blanca per a les rutes). */
export const BACKUP_NAME_RE = /^clio_(?:(mensual|importat|prerestauracio)_)?\d{8}_\d{4,6}\.dump\.enc$/;

function getMasterKey(): Buffer {
  const key = process.env.ENCRYPTION_KEY;
  if (!key || key.length !== 64) {
    throw new Error("ENCRYPTION_KEY not set or invalid (cal openssl rand -hex 32)");
  }
  return Buffer.from(key, "hex");
}

export function getBackupDir(): string {
  return process.env.BACKUP_DIR || path.join(process.env.DRIVE_ROOT_PATH || "./drive-storage", "..", "backups");
}

/** Directoris on es copia cada backup a més de BACKUP_DIR (separats per comes). */
export function getMirrorDirs(): string[] {
  const primary = path.resolve(getBackupDir());
  return (process.env.BACKUP_MIRROR_DIRS || "")
    .split(",")
    .map((d) => d.trim())
    .filter(Boolean)
    .filter((d) => path.resolve(d) !== primary);
}

function allDirs(): string[] {
  return [getBackupDir(), ...getMirrorDirs()];
}

function getRetentionDays(): number {
  return Math.max(1, parseInt(process.env.BACKUP_RETENTION_DAYS || "7", 10) || 7);
}

function getMonthlyRetentionDays(): number {
  return Math.max(1, parseInt(process.env.BACKUP_MONTHLY_RETENTION_DAYS || "31", 10) || 31);
}

function timestampSlug(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function tmpName(dir: string, label: string): string {
  // Ocult (comença per ".") i sense l'extensió .dump.enc: ni la purga ni el llistat el veuen
  return path.join(dir, `.${label}-${crypto.randomBytes(6).toString("hex")}.tmp`);
}

// ─── Processos externs ───────────────────────────────────────────────────────

/** Executa una comanda sense acumular stdout en memòria. Rebutja si el codi de sortida no és 0. */
function run(cmd: string, args: string[], onStdout?: (chunk: Buffer) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => {
      if (stderr.length < STDERR_CAP) stderr += d.toString();
    });
    child.stdout.on("data", (d: Buffer) => onStdout?.(d));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ha acabat amb codi ${code}: ${stderr.trim().slice(-2000) || "(sense sortida)"}`));
    });
  });
}

// ─── Xifratge en streaming ───────────────────────────────────────────────────

/** Xifra un stream a `dest` amb el format IV + text xifrat + authTag. */
async function encryptStreamTo(source: NodeJS.ReadableStream, dest: string): Promise<void> {
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv("aes-256-gcm", getMasterKey(), iv);
  const out = createWriteStream(dest);
  out.write(iv);
  await pipeline(source, cipher, out);
  await fs.appendFile(dest, cipher.getAuthTag());
}

/** Desxifra `src` a `dest`. Falla (i no deixa res vàlid) si l'authTag no quadra. */
async function decryptFileTo(src: string, dest: string): Promise<void> {
  const { size } = await fs.stat(src);
  if (size <= IV_LEN + TAG_LEN) throw new Error("Fitxer de backup massa petit o malmès");
  const fh = await fs.open(src, "r");
  const iv = Buffer.alloc(IV_LEN);
  const tag = Buffer.alloc(TAG_LEN);
  try {
    await fh.read(iv, 0, IV_LEN, 0);
    await fh.read(tag, 0, TAG_LEN, size - TAG_LEN);
  } finally {
    await fh.close();
  }
  const decipher = crypto.createDecipheriv("aes-256-gcm", getMasterKey(), iv);
  decipher.setAuthTag(tag);
  const body = createReadStream(src, { start: IV_LEN, end: size - TAG_LEN - 1 });
  try {
    await pipeline(body, decipher, createWriteStream(dest));
  } catch (e) {
    await fs.unlink(dest).catch(() => null);
    throw new Error(`No s'ha pogut desxifrar el backup (clau incorrecta o fitxer malmès): ${e instanceof Error ? e.message : e}`);
  }
}

/** Compta les taules d'un dump en clar amb `pg_restore --list`. */
async function listDump(plainFile: string): Promise<number> {
  let count = 0;
  let rest = "";
  await run("pg_restore", ["--list", plainFile], (d) => {
    const lines = (rest + d.toString()).split("\n");
    rest = lines.pop() ?? "";
    for (const l of lines) if (l.includes("TABLE DATA")) count++;
  });
  if (rest.includes("TABLE DATA")) count++;
  return count;
}

// ─── Backup ──────────────────────────────────────────────────────────────────

export interface BackupResult {
  ok: boolean;
  filePath?: string;
  sizeBytes?: number;
  durationMs: number;
  verified?: boolean;
  mirrored?: string[];
  mirrorErrors?: string[];
  error?: string;
}

/** Copia un fitxer a un directori de forma atòmica (tmp + rename). */
async function copyInto(src: string, dir: string, name = path.basename(src)): Promise<string> {
  await fs.mkdir(dir, { recursive: true });
  const dest = path.join(dir, name);
  const tmp = tmpName(dir, "copy");
  try {
    await fs.copyFile(src, tmp);
    await fs.rename(tmp, dest);
  } catch (e) {
    await fs.unlink(tmp).catch(() => null);
    throw e;
  }
  return dest;
}

/** Copia el backup a cada BACKUP_MIRROR_DIRS. Un mirall que falla (USB desconnectat) no fa fallar el backup. */
async function mirrorBackup(filePath: string, name?: string): Promise<{ mirrored: string[]; mirrorErrors: string[] }> {
  const mirrored: string[] = [];
  const mirrorErrors: string[] = [];
  for (const dir of getMirrorDirs()) {
    try {
      mirrored.push(await copyInto(filePath, dir, name));
    } catch (e) {
      mirrorErrors.push(`${dir}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { mirrored, mirrorErrors };
}

/**
 * Fa el dump de PostgreSQL, el xifra i el desa a BACKUP_DIR (i als miralls).
 * No verifica — vegeu verifyBackup().
 */
export async function runBackup(opts: { kind?: "prerestauracio" } = {}): Promise<BackupResult> {
  const started = Date.now();
  const dir = getBackupDir();
  let tmp: string | null = null;
  try {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL no configurada");
    getMasterKey(); // falla abans d'engegar pg_dump si no hi ha clau

    await fs.mkdir(dir, { recursive: true });
    tmp = tmpName(dir, "dump");
    const name = `clio_${opts.kind ? `${opts.kind}_` : ""}${timestampSlug()}.dump.enc`;

    // pg_dump → xifratge → disc, sense passar mai pel heap de Node
    const child = spawn("pg_dump", ["-Fc", "--no-owner", "--no-privileges", databaseUrl], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => {
      if (stderr.length < STDERR_CAP) stderr += d.toString();
    });
    const exited = new Promise<void>((res, rej) => {
      child.on("error", rej);
      child.on("close", (code) =>
        code === 0 ? res() : rej(new Error(`pg_dump ha acabat amb codi ${code}: ${stderr.trim().slice(-2000)}`))
      );
    });
    await Promise.all([encryptStreamTo(child.stdout, tmp), exited]).catch((e) => {
      child.kill();
      throw e;
    });

    const filePath = path.join(dir, name);
    await fs.rename(tmp, filePath);
    tmp = null;
    const { size } = await fs.stat(filePath);
    const { mirrored, mirrorErrors } = await mirrorBackup(filePath);

    return { ok: true, filePath, sizeBytes: size, durationMs: Date.now() - started, mirrored, mirrorErrors };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), durationMs: Date.now() - started };
  } finally {
    if (tmp) await fs.unlink(tmp).catch(() => null);
  }
}

/** Desxifra i valida amb `pg_restore --list` (no toca cap base de dades). */
export async function verifyBackup(filePath: string): Promise<{ ok: boolean; tableCount?: number; error?: string }> {
  const tmpFile = tmpName(path.dirname(filePath), "verify");
  try {
    await decryptFileTo(filePath, tmpFile);
    const tableCount = await listDump(tmpFile);
    return { ok: true, tableCount };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    await fs.unlink(tmpFile).catch(() => null);
  }
}

// ─── Rotació: 7 dies de diaris + una mensual ─────────────────────────────────

function isMonthly(name: string): boolean {
  return name.startsWith("clio_mensual_");
}

/**
 * Si la mensual més recent té 30 dies o més (o no n'hi ha cap), copia aquest
 * backup (ja verificat) com a nova mensual a tots els directoris. Així sempre
 * hi ha una còpia d'un mes enrere encara que els diaris només durin una setmana.
 */
export async function promoteMonthlyIfDue(filePath: string): Promise<string | null> {
  const dir = getBackupDir();
  const files = await fs.readdir(dir).catch(() => [] as string[]);
  let newest = 0;
  for (const f of files) {
    if (!isMonthly(f) || !BACKUP_NAME_RE.test(f)) continue;
    const st = await fs.stat(path.join(dir, f)).catch(() => null);
    if (st && st.mtimeMs > newest) newest = st.mtimeMs;
  }
  if (newest && Date.now() - newest < 30 * DAY_MS) return null;

  const name = `clio_mensual_${timestampSlug()}.dump.enc`;
  const dest = await copyInto(filePath, dir, name);
  await mirrorBackup(dest, name);
  return dest;
}

/**
 * Esborra, a BACKUP_DIR i als miralls, els backups diaris de més de
 * BACKUP_RETENTION_DAYS i les mensuals de més de BACKUP_MONTHLY_RETENTION_DAYS
 * (mai la mensual més recent). Retorna quants fitxers ha eliminat.
 */
export async function pruneOldBackups(): Promise<number> {
  const now = Date.now();
  const dailyCutoff = now - getRetentionDays() * DAY_MS;
  const monthlyCutoff = now - getMonthlyRetentionDays() * DAY_MS;
  let deleted = 0;

  for (const dir of allDirs()) {
    let files: string[];
    try {
      files = await fs.readdir(dir);
    } catch {
      continue; // directori inexistent o USB desconnectat — res a netejar
    }
    const entries: { name: string; full: string; mtime: number }[] = [];
    for (const name of files) {
      const full = path.join(dir, name);
      const st = await fs.stat(full).catch(() => null);
      if (!st?.isFile()) continue;
      // Temporals orfes (backup o importació interrompuda) de més d'un dia
      if (name.startsWith(".") && name.endsWith(".tmp")) {
        if (st.mtimeMs < now - DAY_MS) await fs.unlink(full).catch(() => null);
        continue;
      }
      if (BACKUP_NAME_RE.test(name)) entries.push({ name, full, mtime: st.mtimeMs });
    }

    const newestMonthly = entries.filter((e) => isMonthly(e.name)).sort((a, b) => b.mtime - a.mtime)[0];
    for (const e of entries) {
      const expired = isMonthly(e.name)
        ? e !== newestMonthly && e.mtime < monthlyCutoff
        : e.mtime < dailyCutoff;
      if (expired) {
        await fs.unlink(e.full).catch(() => null);
        deleted++;
      }
    }
  }
  return deleted;
}

// ─── Llistat ─────────────────────────────────────────────────────────────────

export interface BackupFileInfo {
  name: string;
  kind: "diari" | "mensual" | "importat" | "prerestauracio";
  sizeBytes: number;
  createdAt: string;
  locations: string[];
}

/** Tots els backups de BACKUP_DIR i dels miralls (agrupats per nom), del més nou al més antic. */
export async function listBackups(): Promise<BackupFileInfo[]> {
  const byName = new Map<string, BackupFileInfo>();
  for (const dir of allDirs()) {
    const files = await fs.readdir(dir).catch(() => [] as string[]);
    for (const name of files) {
      const m = BACKUP_NAME_RE.exec(name);
      if (!m) continue;
      const st = await fs.stat(path.join(dir, name)).catch(() => null);
      if (!st?.isFile()) continue;
      const existing = byName.get(name);
      if (existing) {
        existing.locations.push(dir);
        continue;
      }
      byName.set(name, {
        name,
        kind: (m[1] as BackupFileInfo["kind"] | undefined) ?? "diari",
        sizeBytes: st.size,
        createdAt: st.mtime.toISOString(),
        locations: [dir],
      });
    }
  }
  return [...byName.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Ruta d'un backup pel seu nom (BACKUP_DIR primer, després els miralls), o null. */
export async function resolveBackup(name: string): Promise<string | null> {
  if (!BACKUP_NAME_RE.test(name)) return null;
  for (const dir of allDirs()) {
    const full = path.join(dir, name);
    const st = await fs.stat(full).catch(() => null);
    if (st?.isFile()) return full;
  }
  return null;
}

/** Retorna el backup xifrat més recent, o null si no n'hi ha cap. */
async function findLatestBackup(): Promise<string | null> {
  const latest = (await listBackups())[0];
  return latest ? resolveBackup(latest.name) : null;
}

// ─── Importació d'un fitxer pujat ────────────────────────────────────────────

/**
 * Converteix un fitxer pujat en un backup importat de BACKUP_DIR. Accepta tant
 * un backup xifrat de Clio (.dump.enc) com un `pg_dump -Fc` en clar (capçalera
 * "PGDMP"), que es xifra aquí. Es verifica abans d'acceptar-lo.
 */
export async function importUploadedBackup(uploadedFile: string): Promise<{ ok: boolean; name?: string; tableCount?: number; error?: string }> {
  const dir = getBackupDir();
  const name = `clio_importat_${timestampSlug()}.dump.enc`;
  const tmpEnc = tmpName(dir, "import-enc");
  try {
    const fh = await fs.open(uploadedFile, "r");
    const head = Buffer.alloc(5);
    try {
      await fh.read(head, 0, 5, 0);
    } finally {
      await fh.close();
    }

    let encFile = uploadedFile;
    if (head.toString("latin1") === "PGDMP") {
      await encryptStreamTo(createReadStream(uploadedFile), tmpEnc);
      encFile = tmpEnc;
    }

    const verification = await verifyBackup(encFile);
    if (!verification.ok) return { ok: false, error: verification.error };

    await fs.mkdir(dir, { recursive: true });
    await fs.rename(encFile, path.join(dir, name));
    return { ok: true, name, tableCount: verification.tableCount };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    await fs.unlink(tmpEnc).catch(() => null);
    await fs.unlink(uploadedFile).catch(() => null);
  }
}

// ─── Restauració a la BD en ús ───────────────────────────────────────────────

export interface RestoreJob {
  state: "running" | "done" | "error";
  phase: string;
  name: string;
  startedAt: string;
  finishedAt?: string;
  safetyBackup?: string;
  error?: string;
}

// globalThis: l'estat ha de ser compartit entre rutes (chunks diferents del build)
const g = globalThis as unknown as { __clioRestoreJob?: RestoreJob | null };

export function getRestoreJob(): RestoreJob | null {
  return g.__clioRestoreJob ?? null;
}

/**
 * Restaura un backup a la base de dades en ús (DATABASE_URL). Abans fa un backup
 * de seguretat "prerestauracio" i, si aquest falla, no toca res. La restauració
 * (`pg_restore --clean --single-transaction`) és atòmica: si falla, la BD queda
 * com estava.
 */
export async function restoreBackup(name: string, onPhase?: (phase: string) => void): Promise<{ ok: boolean; safetyBackup?: string; error?: string }> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return { ok: false, error: "DATABASE_URL no configurada" };
  const src = await resolveBackup(name);
  if (!src) return { ok: false, error: "Backup no trobat" };

  const tmpFile = tmpName(getBackupDir(), "restore");
  try {
    onPhase?.("Desxifrant i verificant el backup");
    await fs.mkdir(getBackupDir(), { recursive: true });
    await decryptFileTo(src, tmpFile);
    await listDump(tmpFile);

    onPhase?.("Fent un backup de seguretat de l'estat actual");
    const safety = await runBackup({ kind: "prerestauracio" });
    if (!safety.ok) throw new Error(`No s'ha pogut fer el backup de seguretat previ: ${safety.error}`);
    const safetyBackup = path.basename(safety.filePath!);

    onPhase?.("Restaurant la base de dades");
    await run("pg_restore", [
      "--clean", "--if-exists", "--no-owner", "--no-privileges", "--single-transaction", "--exit-on-error",
      "-d", databaseUrl, tmpFile,
    ]);
    return { ok: true, safetyBackup };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    await fs.unlink(tmpFile).catch(() => null);
  }
}

/** Engega restoreBackup() en segon pla (pot trigar minuts). Retorna false si ja n'hi ha una en curs. */
export function startRestoreJob(name: string, onDone: (job: RestoreJob) => Promise<void> | void): boolean {
  if (g.__clioRestoreJob?.state === "running") return false;
  const job: RestoreJob = { state: "running", phase: "Iniciant", name, startedAt: new Date().toISOString() };
  g.__clioRestoreJob = job;
  void restoreBackup(name, (phase) => { job.phase = phase; })
    .then(async (r) => {
      job.state = r.ok ? "done" : "error";
      job.phase = r.ok ? "Restauració completada" : "Error";
      job.safetyBackup = r.safetyBackup;
      job.error = r.error;
      job.finishedAt = new Date().toISOString();
      await Promise.resolve(onDone(job)).catch(() => null);
    });
  return true;
}

// ─── Simulacre de restauració ────────────────────────────────────────────────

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

  const tmpFile = tmpName(getBackupDir(), "drill");
  let created = false;
  try {
    await decryptFileTo(latest, tmpFile);

    await run("psql", [adminUrl.toString(), "-c", `CREATE DATABASE "${scratchName}"`]);
    created = true;

    await run("pg_restore", ["--no-owner", "--no-privileges", "-d", scratchUrl.toString(), tmpFile]);

    let out = "";
    await run("psql", [scratchUrl.toString(), "-t", "-c", `SELECT count(*) FROM "User"`], (d) => { out += d.toString(); });
    const userCount = parseInt(out.trim(), 10);
    if (Number.isNaN(userCount)) throw new Error("Consulta de sanitat sense resultat numèric");

    return { ok: true, userCount };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    await fs.unlink(tmpFile).catch(() => null);
    if (created) {
      await run("psql", [adminUrl.toString(), "-c", `DROP DATABASE IF EXISTS "${scratchName}"`]).catch(() => null);
    }
  }
}
