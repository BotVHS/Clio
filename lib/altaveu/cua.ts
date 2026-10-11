/**
 * Altaveu v2 — cua de feines (docs/altaveu/v2-pla.md §9.1). NOMÉS servidor.
 *
 * Cua BullMQ «altaveu» (amb Redis) o cues en memòria (sense), amb semàfors
 * separats perquè una preparació llarga no bloquegi els renders:
 *
 * | Feina           | Semàfor          | Prioritat (menor = abans)         |
 * |-----------------|------------------|-----------------------------------|
 * | preparar-recurs | semPreparar (2)  | 3                                 |
 * | renderitzar     | semRender (1)    | 2 (FINAL), 1 (PREVISUALITZACIO)   |
 * | fotograma       | semFotograma (1) | síncrona, fora de la cua, ≤ 10 s  |
 *
 * Represa després d'un reinici (`recuperarAltaveu`): recursos en estat actiu i
 * exportacions PENDENT/RENDERITZANT es tornen a encuar. Neteja diària
 * (`netejarAltaveu`, cron a instrumentation-node.ts): retenció de recursos
 * (usatAt), d'exportacions i previsualitzacions, temporals i directoris orfes.
 *
 * Variables: ALTAVEU_CONCURRENCIA_PREPARAR (2) · ALTAVEU_CONCURRENCIA_RENDER (1)
 * · ALTAVEU_FONT_RETENCIO_DIES (14) · ALTAVEU_EXPORT_RETENCIO_DIES (60) ·
 * ALTAVEU_PREVISUALITZACIO_RETENCIO_DIES (2).
 *
 * Els mòduls de feina (preparació de D i render de B) s'importen de manera
 * diferida: lib/altaveu/db.ts importa aquest fitxer i el render importa db.ts.
 */

import fs from "fs/promises";
import os from "os";
import path from "path";
import { randomUUID } from "crypto";
import { Queue, Worker, type Job } from "bullmq";
import { logger } from "../logger";
import { createQueueConnection } from "../redis";
import { prisma } from "../prisma";
import { resolvePhysicalPath } from "../drive-storage";
import { RECURS_ESTATS_ACTIUS } from "./base";

// ─── Configuració ─────────────────────────────────────────────────────────────

function numEnv(name: string, def: number, min: number, max: number): number {
  const v = Number(process.env[name] ?? "");
  return process.env[name]?.trim() && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
}
const concPreparar = () => Math.round(numEnv("ALTAVEU_CONCURRENCIA_PREPARAR", numEnv("ALTAVEU_CONCURRENCIA_DESCARREGA", 2, 1, 4), 1, 4));
const concRender = () => Math.round(numEnv("ALTAVEU_CONCURRENCIA_RENDER", 1, 1, 3));

const QUEUE_NAME = "altaveu";

type JobData = { tipus: "preparar-recurs"; recursId: string; intent: number; ampliar?: { inici: number; fi: number } | null } | { tipus: "renderitzar"; exportId: string; intent: number };

// ─── Semàfors i controls ──────────────────────────────────────────────────────

class Semafor {
  private actius = 0;
  private espera: Array<() => void> = [];
  constructor(private max: () => number) {}
  async adquirir(): Promise<() => void> {
    while (this.actius >= this.max()) await new Promise<void>((r) => this.espera.push(r));
    this.actius++;
    let alliberat = false;
    return () => {
      if (alliberat) return;
      alliberat = true;
      this.actius--;
      this.espera.shift()?.();
    };
  }
  get ocupat(): boolean {
    return this.actius >= this.max();
  }
}

interface Pendent {
  id: string;
  prioritat: number;
  ordre: number;
  executa: () => Promise<void>;
}

interface EstatCua {
  semPreparar: Semafor;
  semRender: Semafor;
  fotograma: { ocupat: boolean };
  controls: Map<string, AbortController>;
  pendentsPreparar: Pendent[];
  pendentsRender: Pendent[];
  enCurs: Set<string>;
  comptador: number;
  queue: Queue<JobData> | null | undefined;
  worker: Worker<JobData> | null;
  iniciat: boolean;
}

const g = globalThis as unknown as { __altaveuCuaV2?: EstatCua };
function estat(): EstatCua {
  g.__altaveuCuaV2 ??= {
    semPreparar: new Semafor(concPreparar),
    semRender: new Semafor(concRender),
    fotograma: { ocupat: false },
    controls: new Map(),
    pendentsPreparar: [],
    pendentsRender: [],
    enCurs: new Set(),
    comptador: 0,
    queue: undefined,
    worker: null,
    iniciat: false,
  };
  return g.__altaveuCuaV2;
}

function getQueue(): Queue<JobData> | null {
  const s = estat();
  if (s.queue !== undefined) return s.queue;
  const connection = createQueueConnection();
  if (!connection) return (s.queue = null);
  s.queue = new Queue<JobData>(QUEUE_NAME, {
    connection,
    defaultJobOptions: { attempts: 1, removeOnComplete: { age: 3600, count: 500 }, removeOnFail: { age: 86400 } },
  });
  return s.queue;
}

// ─── Execució ─────────────────────────────────────────────────────────────────

async function ambControl(id: string, fn: (signal: AbortSignal) => Promise<void>): Promise<void> {
  const s = estat();
  const ac = new AbortController();
  s.controls.set(id, ac);
  try {
    await fn(ac.signal);
  } finally {
    if (s.controls.get(id) === ac) s.controls.delete(id);
  }
}

async function executaPreparacio(recursId: string, intent: number, ampliar: { inici: number; fi: number } | null): Promise<void> {
  const allibera = await estat().semPreparar.adquirir();
  try {
    const { processarRecurs } = await import("./preparacio");
    await ambControl(recursId, (signal) => processarRecurs(recursId, ampliar, { signal, intent }));
  } finally {
    allibera();
  }
}

// ─── Lease dels renders (represa amb diversos processos) ─────────────────────

/** Identificador d'aquest procés (host:pid:aleatori): un reinici és un procés nou. */
export const PROCES_ID = `${os.hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
/** Durada del lease; es renova cada LEASE_MS / 3 mentre el render és viu. */
export const LEASE_MS = 90_000;

/** El render és d'un ALTRE procés que encara en renova el lease (la represa no l'ha de tocar). */
export function leaseAlie(e: { procesId?: string | null; leaseFins?: Date | null }, ara: Date = new Date(), proces: string = PROCES_ID): boolean {
  return !!e.procesId && e.procesId !== proces && !!e.leaseFins && e.leaseFins.getTime() > ara.getTime();
}

/**
 * Pren el lease d'una exportació (si és lliure, caducat o ja és nostre). Retorna una funció
 * que l'allibera, o null si el té un altre procés viu. Sense BD (tests) no bloqueja.
 */
async function prenLease(exportId: string): Promise<(() => Promise<void>) | null> {
  const fins = () => new Date(Date.now() + LEASE_MS);
  try {
    const r = await prisma.videoExport.updateMany({
      where: { id: exportId, OR: [{ procesId: null }, { procesId: PROCES_ID }, { leaseFins: null }, { leaseFins: { lt: new Date() } }] },
      data: { procesId: PROCES_ID, leaseFins: fins() },
    });
    if (!r.count) {
      const e = await prisma.videoExport.findUnique({ where: { id: exportId }, select: { id: true } });
      if (e) return null; // existeix i és d'un altre procés
    }
  } catch {
    return async () => undefined;
  }
  const timer = setInterval(() => {
    void prisma.videoExport.updateMany({ where: { id: exportId, procesId: PROCES_ID }, data: { leaseFins: fins() } }).catch(() => null);
  }, Math.round(LEASE_MS / 3));
  timer.unref?.();
  return async () => {
    clearInterval(timer);
    await prisma.videoExport.updateMany({ where: { id: exportId, procesId: PROCES_ID }, data: { procesId: null, leaseFins: null } }).catch(() => null);
  };
}

async function executaRender(exportId: string, intent: number): Promise<void> {
  const allibera = await estat().semRender.adquirir();
  try {
    const lease = await prenLease(exportId);
    if (!lease) {
      logger.info({ exportId }, "[altaveu] Render en curs en un altre procés: no es duplica");
      return;
    }
    try {
      const { renderitzarExport } = await import("./render/feina");
      await ambControl(exportId, (signal) => renderitzarExport(exportId, { signal, intent }));
    } finally {
      await lease();
    }
  } finally {
    allibera();
  }
}

function bombejar(): void {
  const s = estat();
  // Renders primer (l'usuari està esperant), per prioritat i ordre d'arribada
  while (!s.semRender.ocupat && s.pendentsRender.length) {
    const p = s.pendentsRender.shift()!;
    llanca(p);
  }
  while (!s.semPreparar.ocupat && s.pendentsPreparar.length) {
    const p = s.pendentsPreparar.shift()!;
    llanca(p);
  }
}

function llanca(p: Pendent): void {
  const s = estat();
  s.enCurs.add(p.id);
  p.executa()
    .catch((err) => logger.error({ err: String(err), id: p.id }, "[altaveu] Error inesperat a la cua"))
    .finally(() => {
      s.enCurs.delete(p.id);
      bombejar();
    });
}

function afegeixMemoria(llista: Pendent[], id: string, prioritat: number, executa: () => Promise<void>): void {
  const s = estat();
  if (s.enCurs.has(id) || llista.some((x) => x.id === id)) return;
  llista.push({ id, prioritat, ordre: s.comptador++, executa });
  llista.sort((a, b) => a.prioritat - b.prioritat || a.ordre - b.ordre);
  bombejar();
}

// ─── API pública (signatures del contracte de la Fase 0) ──────────────────────

/** Encua la preparació d'un recurs (o l'ampliació de l'interval descarregat). Idempotent per intent. */
export async function encuarPreparacio(recursId: string, intent: number, ampliar?: { inici: number; fi: number } | null): Promise<void> {
  const q = getQueue();
  if (q) {
    startAltaveuWorker();
    await q.add("preparar-recurs", { tipus: "preparar-recurs", recursId, intent, ampliar: ampliar ?? null }, { jobId: `prep-${recursId}-${intent}`, priority: 3 });
    return;
  }
  afegeixMemoria(estat().pendentsPreparar, recursId, 3, () => executaPreparacio(recursId, intent, ampliar ?? null));
}

async function prioritatRender(exportId: string): Promise<number> {
  try {
    const e = await prisma.videoExport.findUnique({ where: { id: exportId }, select: { tipus: true } });
    return e?.tipus === "PREVISUALITZACIO" ? 1 : 2;
  } catch {
    return 2;
  }
}

/** Encua el render d'una exportació. Les previsualitzacions (360p) passen davant. Idempotent per intent. */
export async function encuarRender(exportId: string, intent: number): Promise<void> {
  const prioritat = await prioritatRender(exportId);
  const q = getQueue();
  if (q) {
    startAltaveuWorker();
    await q.add("renderitzar", { tipus: "renderitzar", exportId, intent }, { jobId: `exp-${exportId}-${intent}`, priority: prioritat });
    return;
  }
  afegeixMemoria(estat().pendentsRender, exportId, prioritat, () => executaRender(exportId, intent));
}

/**
 * Avorta una feina pendent o en curs (recurs o exportació) en aquest procés.
 * Les rutes canvien abans l'estat a la BD (CANCELLAT): una feina de BullMQ
 * que encara no ha començat ho veurà en començar i no farà res.
 */
export function abortar(id: string): void {
  const s = estat();
  s.pendentsPreparar = s.pendentsPreparar.filter((p) => p.id !== id);
  s.pendentsRender = s.pendentsRender.filter((p) => p.id !== id);
  s.controls.get(id)?.abort();
}

/** Posició (1 = la següent) de cada feina pendent, per id de recurs o d'exportació. */
export async function posicionsCua(): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  try {
    const [exps, recs] = await Promise.all([
      prisma.videoExport.findMany({ where: { estat: "PENDENT" }, select: { id: true, tipus: true }, orderBy: { createdAt: "asc" }, take: 1000 }),
      prisma.videoRecurs.findMany({ where: { estat: "PENDENT" }, select: { id: true }, orderBy: { createdAt: "asc" }, take: 1000 }),
    ]);
    const ordenades = [...exps.filter((e) => e.tipus === "PREVISUALITZACIO"), ...exps.filter((e) => e.tipus !== "PREVISUALITZACIO")];
    ordenades.forEach((e, i) => out.set(e.id, i + 1));
    recs.forEach((r, i) => out.set(r.id, i + 1));
  } catch {
    // Sense BD (tests): posicions de la cua en memòria
    const s = estat();
    s.pendentsRender.forEach((p, i) => out.set(p.id, i + 1));
    s.pendentsPreparar.forEach((p, i) => out.set(p.id, i + 1));
  }
  return out;
}

/**
 * Crea i encua les exportacions de `exportarEnLlest` d'un projecte quan tots
 * els seus recursos són LLEST (la implementació és a lib/altaveu/db.ts, de A;
 * aquí es reexporta perquè D la cridi des de la cua sense dependre de db.ts).
 */
export async function encuaExportarEnLlest(projecteId: string): Promise<string[]> {
  const { encuaExportarEnLlest: f } = await import("./db");
  return f(projecteId);
}

/** Arrenca el worker (instrumentation-node.ts). Idempotent. Reprèn les feines a mitges. */
export function startAltaveuWorker(): void {
  const s = estat();
  if (s.iniciat) return;
  s.iniciat = true;
  const conn = createQueueConnection();
  if (conn) {
    s.worker = new Worker<JobData>(
      QUEUE_NAME,
      (job: Job<JobData>) => (job.data.tipus === "renderitzar" ? executaRender(job.data.exportId, job.data.intent) : executaPreparacio(job.data.recursId, job.data.intent, job.data.ampliar ?? null)),
      { connection: conn, concurrency: concPreparar() + concRender(), lockDuration: 120_000 },
    );
    s.worker.on("failed", (job, err) => logger.error({ err, jobId: job?.id }, "[workers:altaveu] job failed"));
    logger.info("[altaveu] Cua BullMQ «altaveu» activa");
  } else {
    logger.info("[altaveu] Cua en memòria (sense Redis)");
  }
  void recuperarAltaveu().catch((err) => logger.warn({ err: String(err) }, "[altaveu] No s'han pogut reprendre les feines pendents"));
}

/** Després d'un reinici: torna a encuar recursos i exportacions que estaven en curs. */
export async function recuperarAltaveu(): Promise<void> {
  const [recs, exps] = await Promise.all([
    prisma.videoRecurs.findMany({ where: { estat: { in: RECURS_ESTATS_ACTIUS } }, select: { id: true, intents: true }, orderBy: { createdAt: "asc" } }),
    prisma.videoExport.findMany({ where: { estat: { in: ["PENDENT", "RENDERITZANT"] } }, select: { id: true, intents: true, procesId: true, leaseFins: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const q = getQueue();
  const viu = async (jobId: string) => {
    if (!q) return false;
    const job = await q.getJob(jobId);
    const st = job ? await job.getState() : null;
    if (st === "waiting" || st === "active" || st === "delayed" || st === "prioritized" || st === "waiting-children") return true;
    if (job) await job.remove().catch(() => null);
    return false;
  };
  for (const r of recs) if (!(await viu(`prep-${r.id}-${r.intents}`))) await encuarPreparacio(r.id, r.intents);
  const ara = new Date();
  let alienes = 0;
  for (const e of exps) {
    // Un altre procés viu (lease vigent) l'està renderitzant: no es toca
    if (leaseAlie(e, ara)) {
      alienes++;
      continue;
    }
    if (await viu(`exp-${e.id}-${e.intents}`)) continue;
    // Un render interromput (lease caducat o d'aquest procés) torna a començar de zero
    await prisma.videoExport.updateMany({
      where: { id: e.id, estat: "RENDERITZANT", OR: [{ procesId: null }, { procesId: PROCES_ID }, { leaseFins: null }, { leaseFins: { lt: ara } }] },
      data: { estat: "PENDENT", progres: 0, fase: "A la cua (represa)", procesId: null, leaseFins: null },
    });
    await encuarRender(e.id, e.intents);
  }
  if (alienes) logger.info({ exportacions: alienes }, "[altaveu] Renders d'altres processos vius: no es reprenen");
  if (recs.length || exps.length) logger.info({ recursos: recs.length, exportacions: exps.length }, "[altaveu] Feines represes");
}

/**
 * Fotograma de comprovació: executa `fn` amb el semàfor propi (1) i un límit de
 * temps. Retorna null si ja n'hi ha un en curs (la ruta respon 429).
 */
export async function ambSemaforFotograma<T>(fn: (signal: AbortSignal) => Promise<T>, timeoutMs = 10_000): Promise<T | null> {
  const s = estat().fotograma;
  if (s.ocupat) return null;
  s.ocupat = true;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    return await fn(ac.signal);
  } finally {
    clearTimeout(timer);
    s.ocupat = false;
  }
}

// ─── Neteja (cron diari) ──────────────────────────────────────────────────────

/** Orígens que es poden tornar a obtenir (un recurs arxivat es pot restaurar). */
const ORIGENS_REPRODUIBLES = ["PLE_MUNICIPAL", "PLE_PARLAMENT", "YOUTUBE", "DRIVE"];

async function esborra(rel: string | null | undefined): Promise<void> {
  if (rel) await fs.unlink(resolvePhysicalPath(rel)).catch(() => null);
}

async function esborrarExport(e: { path: string | null; srtPath: string | null; posterPath: string | null }): Promise<void> {
  await Promise.all([esborra(e.path), esborra(e.srtPath), esborra(e.posterPath)]);
}

/** Ids dels recursos que fan servir les marques (logo, intro i outro de `VideoMarca.dades`). */
export async function recursosDeMarques(): Promise<Set<string>> {
  const out = new Set<string>();
  const marques = await prisma.videoMarca.findMany({ select: { dades: true } }).catch(() => [] as Array<{ dades: unknown }>);
  for (const m of marques) {
    const d = m.dades && typeof m.dades === "object" ? (m.dades as Record<string, unknown>) : {};
    for (const k of ["logoRecursId", "introRecursId", "outroRecursId"]) if (typeof d[k] === "string" && d[k]) out.add(d[k] as string);
  }
  return out;
}

/**
 * Retenció i neteja:
 *  1. Recursos reproduïbles sense ús (usatAt) fa ALTAVEU_FONT_RETENCIO_DIES → ARXIVAT
 *     (s'esborren els fitxers; es poden restaurar). Les pujades, gravacions i la
 *     biblioteca no es purguen mai automàticament.
 *  2. Exportacions FINAL de fa més d'ALTAVEU_EXPORT_RETENCIO_DIES: s'esborra el fitxer (la fila es conserva).
 *  3. Previsualitzacions de fa més d'ALTAVEU_PREVISUALITZACIO_RETENCIO_DIES i
 *     exportacions en ERROR/CANCELLAT de fa més de 7 dies: fila i fitxers.
 *  4. Temporals de més de 12 h i directoris de projectes/recursos que ja no existeixen.
 */
export async function netejarAltaveu(): Promise<{ arxivats: number; exportacions: number; esborrades: number; orfes: number }> {
  const dies = (nom: string, def: number) => numEnv(nom, def, 1, 3650);
  const ara = Date.now();
  const limitFont = new Date(ara - dies("ALTAVEU_FONT_RETENCIO_DIES", 14) * 86400_000);
  const limitExport = new Date(ara - dies("ALTAVEU_EXPORT_RETENCIO_DIES", 60) * 86400_000);
  const limitPrev = new Date(ara - dies("ALTAVEU_PREVISUALITZACIO_RETENCIO_DIES", 2) * 86400_000);
  const limitErrors = new Date(ara - 7 * 86400_000);

  // 1. Recursos sense ús
  const vells = await prisma.videoRecurs.findMany({
    where: {
      estat: "LLEST",
      origenTipus: { in: ORIGENS_REPRODUIBLES },
      OR: [{ usatAt: { lt: limitFont } }, { usatAt: null, updatedAt: { lt: limitFont } }],
    },
    select: { id: true, projectes: { select: { projecte: { select: { exportacions: { where: { estat: { in: ["PENDENT", "RENDERITZANT"] } }, select: { id: true } } } } } } },
    take: 500,
  });
  // Els recursos que una marca fa servir (logo, intro, outro) són en ús encara que cap projecte
  // no els referenciï: no s'arxiven (l'exportació els necessita) i se'n renova `usatAt`
  const deMarca = vells.length ? await recursosDeMarques() : new Set<string>();
  const enUsMarca = vells.filter((r) => deMarca.has(r.id)).map((r) => r.id);
  if (enUsMarca.length) await prisma.videoRecurs.updateMany({ where: { id: { in: enUsMarca } }, data: { usatAt: new Date(ara) } }).catch(() => null);
  let arxivats = 0;
  for (const r of vells) {
    if (deMarca.has(r.id)) continue;
    if (r.projectes.some((p) => p.projecte.exportacions.length)) continue;
    const u = await prisma.videoRecurs.updateMany({
      where: { id: r.id, estat: "LLEST" },
      data: { estat: "ARXIVAT", fase: null, fontPath: null, proxyPath: null, proxyMobilPath: null, spritePath: null, onaPath: null, mida: null },
    });
    if (!u.count) continue;
    // El pòster es conserva per a la llista; la resta de fitxers del recurs s'esborren
    const dir = resolvePhysicalPath(path.posix.join("altaveu", "recursos", r.id));
    for (const f of await fs.readdir(dir).catch(() => [] as string[])) if (!f.startsWith("poster")) await fs.rm(path.join(dir, f), { recursive: true, force: true }).catch(() => null);
    arxivats++;
  }

  // 2. Exportacions finals antigues: fora el fitxer
  const exps = await prisma.videoExport.findMany({ where: { tipus: "FINAL", estat: "COMPLETAT", path: { not: null }, completatAt: { lt: limitExport } }, select: { id: true, path: true, srtPath: true, posterPath: true } });
  for (const e of exps) {
    await esborrarExport(e);
    await prisma.videoExport.update({ where: { id: e.id }, data: { path: null, srtPath: null, posterPath: null } });
  }

  // 3. Previsualitzacions i exportacions fallides
  const fora = await prisma.videoExport.findMany({
    where: { OR: [{ tipus: "PREVISUALITZACIO", createdAt: { lt: limitPrev }, estat: { notIn: ["PENDENT", "RENDERITZANT"] } }, { estat: { in: ["ERROR", "CANCELLAT"] }, createdAt: { lt: limitErrors } }] },
    select: { id: true, path: true, srtPath: true, posterPath: true },
  });
  // (les files s'esborren: també el manifest i l'informe de sonoritat que hi ha al costat de l'MP4)
  if (fora.length) {
    const { esborrarFitxersExport } = await import("./render/feina");
    for (const e of fora) await esborrarFitxersExport(e);
  }
  if (fora.length) await prisma.videoExport.deleteMany({ where: { id: { in: fora.map((e) => e.id) } } });

  // 4. Temporals i orfes
  let orfes = 0;
  const netejaDir = async (sub: "projectes" | "recursos") => {
    const arrel = resolvePhysicalPath(path.posix.join("altaveu", sub));
    const ids = await fs.readdir(arrel).catch(() => [] as string[]);
    if (!ids.length) return;
    const existents = new Set(
      sub === "projectes"
        ? (await prisma.videoProjecte.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((x) => x.id)
        : (await prisma.videoRecurs.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((x) => x.id),
    );
    for (const id of ids) {
      const abs = path.join(arrel, id);
      if (!existents.has(id)) {
        const st = await fs.stat(abs).catch(() => null);
        // Marge d'1 h: un recurs o projecte acabat de crear pot no ser encara a la BD
        if (st && ara - st.mtimeMs > 3600_000) {
          await fs.rm(abs, { recursive: true, force: true }).catch(() => null);
          orfes++;
        }
        continue;
      }
      const tmp = path.join(abs, "tmp");
      for (const t of await fs.readdir(tmp).catch(() => [] as string[])) {
        const st = await fs.stat(path.join(tmp, t)).catch(() => null);
        if (st && ara - st.mtimeMs > 12 * 3600_000) {
          await fs.rm(path.join(tmp, t), { recursive: true, force: true }).catch(() => null);
          orfes++;
        }
      }
    }
  };
  try {
    await netejaDir("projectes");
    await netejaDir("recursos");
  } catch (err) {
    logger.warn({ err: String(err) }, "[altaveu] Error netejant temporals");
  }

  return { arxivats, exportacions: exps.length, esborrades: fora.length, orfes };
}
