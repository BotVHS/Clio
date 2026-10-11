/**
 * Altaveu v2 — fotograma de comprovació (docs/altaveu/v2-pla.md §9.2 i §10.3).
 * NOMÉS servidor.
 *
 * Renderitza amb ffmpeg UN fotograma de l'edició desada a l'instant t (PNG),
 * amb el mateix planificador que l'exportació però amb una finestra
 * [t, t + 1/fps) de la línia de temps: només hi entren els clips actius (i,
 * si t cau dins d'una transició de la pista principal, la finestra comença a
 * l'inici de la transició). Sense àudio. Semàfor propi (1) i ≤ 10 s
 * (lib/altaveu/cua.ts: ambSemaforFotograma).
 */

import fs from "fs/promises";
import path from "path";
import { prisma } from "../../prisma";
import { resolvePhysicalPath } from "../../drive-storage";
import type { FormatClip } from "../base";
import { parseEdicioV2 } from "../edicio";
import { dirProjecte, marcaDe } from "../db";
import { argsRender, construeixFiltre } from "./filtres";
import { SELECT_RECURS_RENDER, Cancellat, entornRender, escriuAuxiliars, executa, ffmpegBin, recursMeta, recursosNecessaris } from "./feina";
import { ErrorRender, planificaRender } from "./planificador";
import { clipsAPrerenderitzar, preparaPrerenders } from "./prerender";
import { preparaActiusRender } from "../grafics/actius-server";
import { preparaRenderGl } from "./finestres-gl";

/** Escala del fotograma de comprovació (540 px al costat curt): prou per comparar i ràpid. */
export const ESCALA_FOTOGRAMA = 0.5;

export interface OpcionsFotograma {
  projecteId: string;
  format: FormatClip;
  /** segons de la línia de temps */
  t: number;
  signal?: AbortSignal;
  escala?: number;
}

/** PNG del fotograma (Buffer). Llança ErrorRender amb un missatge per a l'usuari. */
export async function renderitzaFotograma(op: OpcionsFotograma): Promise<Buffer> {
  const p = await prisma.videoProjecte.findUnique({ where: { id: op.projecteId }, select: { id: true, edicio: true, espaiMunicipalId: true, marca: { select: { dades: true } } } });
  if (!p) throw new ErrorRender("Projecte no trobat");
  const edicio = parseEdicioV2(p.edicio);
  const marca = p.marca ? marcaDe(p.marca.dades) : null;
  const recursos = await prisma.videoRecurs.findMany({ where: { id: { in: recursosNecessaris(edicio, marca) } }, select: SELECT_RECURS_RENDER });
  const tmpAbs = resolvePhysicalPath(path.posix.join(dirProjecte(p.id), "tmp", `fotograma-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`));
  try {
    const entorn = entornRender(recursos.filter((r) => r.estat === "LLEST" || r.estat === "AMPLIANT"), tmpAbs);
    const fps = edicio.fps || 30;
    const escala = op.escala ?? ESCALA_FOTOGRAMA;
    const finestra = { de: op.t, a: op.t + 1 / fps };
    const metes = new Map(recursos.map((r) => [r.id, recursMeta(r)]));
    // Mateixos passos previs que l'exportació (feina.ts), limitats als clips de la finestra:
    // fonts/Lottie pujats, pre-renders (rampes, revers, seqüències niades, text ric…) i GL
    await fs.mkdir(tmpAbs, { recursive: true });
    const fontsDir = await preparaActiusRender(edicio, marca, tmpAbs, entorn.fontsDir, { espaiMunicipalId: p.espaiMunicipalId });
    if (fontsDir) entorn.fontsDir = fontsDir;
    // Mateix ordre que feina.ts: efectes GL → pre-renders → finestres de transició GL
    const prerenders = async (eGl: typeof edicio) => {
      if (!clipsAPrerenderitzar(eGl).length) return;
      const dirCache = resolvePhysicalPath(path.posix.join(dirProjecte(p.id), "cache", "prerender"));
      const pre = await preparaPrerenders(eGl, { dirTmp: tmpAbs, format: op.format, escala, recursos: metes, entorn, signal: op.signal, dirCache, finestra });
      entorn.prerender = (id) => pre.get(id) ?? null;
    };
    const edicioGl = await preparaRenderGl(edicio, metes, entorn, { format: op.format, escala, marca, dirTmp: path.join(tmpAbs, "gl"), signal: op.signal, finestra, prerenders });
    const gr = planificaRender(edicioGl, metes, entorn, {
      format: op.format,
      escala,
      marca,
      finestra,
      senseAudio: true,
    });
    const filtre = construeixFiltre(gr, entorn);
    const script = await escriuAuxiliars(tmpAbs, filtre);
    const args = argsRender(gr, filtre, { sortida: "-", mode: "png", filtreScript: script });
    const { buffer } = await executa(ffmpegBin(), args, { signal: op.signal, binari: true, timeoutMs: 10_000 });
    if (!buffer || buffer.length < 100) throw new ErrorRender("ffmpeg no ha generat el fotograma");
    return buffer;
  } catch (err) {
    if (err instanceof Cancellat) throw new ErrorRender("S'ha superat el temps màxim del fotograma");
    throw err;
  } finally {
    await fs.rm(tmpAbs, { recursive: true, force: true }).catch(() => null);
  }
}
