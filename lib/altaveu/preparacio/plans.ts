/**
 * Altaveu v3 · P1 (C12) — detecció de canvis de pla amb ffmpeg (CPU) sobre
 * el proxy del recurs: `scdet` (amb llindar) i, si el binari no el té,
 * `select='gt(scene,X)'`. Desa el resultat a `VideoRecurs.plans` (temps del
 * recurs). NOMÉS servidor (la part pura és exportada per als tests).
 *
 * Feina «derivar» lleugera: s'executa en segon pla dins del procés (una per
 * recurs alhora, `nice`), i la ruta respon de seguida; el client consulta
 * l'estat (`estatPlans`).
 */

import { existsSync } from "fs";
import { prisma } from "../../prisma";
import { logger } from "../../logger";
import { resolvePhysicalPath } from "../../drive-storage";
import { configRecursos } from "../fonts/comu";
import { argsPlans, executa, ffmpegBin, parsePlans } from "./ffmpeg";

/** Llindar de `scdet` (0-100) a partir d'una sensibilitat 0-1 (1 = detecta més canvis) */
export function llindarScdet(sensibilitat: number): number {
  const s = Math.min(1, Math.max(0, sensibilitat));
  return Math.round((30 - s * 26) * 10) / 10;
}

/** Llindar de `select=gt(scene,X)` (0-1) a partir de la sensibilitat */
export function llindarSelect(sensibilitat: number): number {
  const s = Math.min(1, Math.max(0, sensibilitat));
  return Math.round((0.6 - s * 0.5) * 100) / 100;
}

export function argsPlansSelect(entrada: string, llindar: number): string[] {
  return ["-hide_banner", "-nostdin", "-loglevel", "error", "-i", entrada, "-an", "-vf", `select='gt(scene,${llindar})',metadata=print:file=-`, "-f", "null", "-"];
}

/** Temps (s del fitxer) a partir de la sortida de `select` + `metadata=print` («pts_time:12.3») */
export function parsePlansSelect(stdout: string, separacioMin = 1): number[] {
  const out: number[] = [];
  for (const m of Array.from(stdout.matchAll(/pts_time:([\d.]+)/g))) {
    const t = parseFloat(m[1]);
    if (!Number.isFinite(t)) continue;
    if (out.length && t - out[out.length - 1] < separacioMin) continue;
    out.push(Math.round(t * 100) / 100);
  }
  return out;
}

const enCurs = new Map<string, { inici: number; promesa: Promise<void> }>();

export function estatPlans(recursId: string): { enCurs: boolean } {
  return { enCurs: enCurs.has(recursId) };
}

/**
 * Llança la detecció (si no n'hi ha cap en curs per a aquest recurs). Retorna
 * false si el recurs no té vídeo preparat.
 */
export async function llancaDeteccioPlans(recursId: string, sensibilitat = 0.5, separacioMin = 1): Promise<boolean> {
  if (enCurs.has(recursId)) return true;
  const r = await prisma.videoRecurs.findUnique({ where: { id: recursId }, select: { id: true, tipus: true, estat: true, proxyMobilPath: true, proxyPath: true, fitxerOffset: true } });
  const cami = r?.proxyMobilPath ?? r?.proxyPath ?? null;
  if (!r || r.tipus !== "VIDEO" || r.estat !== "LLEST" || !cami) return false;
  const abs = resolvePhysicalPath(cami);
  if (!existsSync(abs)) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45 * 60_000);
  const nice = configRecursos().nice;
  const promesa = (async () => {
    let plans: number[];
    try {
      const { stdout } = await executa(ffmpegBin(), argsPlans(abs, llindarScdet(sensibilitat)), { signal: ctrl.signal, nice, timeoutMs: 45 * 60_000 });
      plans = parsePlans(stdout, separacioMin);
    } catch (err) {
      if (ctrl.signal.aborted) throw err;
      logger.info({ err: String(err), recursId }, "[altaveu] scdet no disponible: es prova amb select");
      const { stdout } = await executa(ffmpegBin(), argsPlansSelect(abs, llindarSelect(sensibilitat)), { signal: ctrl.signal, nice, timeoutMs: 45 * 60_000 });
      plans = parsePlansSelect(stdout, separacioMin);
    }
    const offset = r.fitxerOffset ?? 0;
    const temps = plans.map((t) => Math.round((t + offset) * 100) / 100);
    await prisma.videoRecurs.update({ where: { id: recursId }, data: { plans: temps } });
    logger.info({ recursId, plans: temps.length }, "[altaveu] Canvis de pla detectats");
  })()
    .catch((err) => logger.warn({ err: String(err), recursId }, "[altaveu] Error detectant els canvis de pla"))
    .finally(() => {
      clearTimeout(timer);
      enCurs.delete(recursId);
    });
  enCurs.set(recursId, { inici: Date.now(), promesa });
  return true;
}
