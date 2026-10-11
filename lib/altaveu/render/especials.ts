/**
 * Altaveu v3 (P6) — EXPORTACIONS ESPECIALS i PREVISUALITZACIÓ DE TRAMS. NOMÉS servidor.
 *
 *   F11: fotograma PNG (resolució completa), GIF (paleta optimitzada:
 *        palettegen stats_mode=diff + paletteuse amb dither de Bayer) i clip
 *        MP4 mut, d'un tram [de, a) de l'edició DESADA;
 *   F14: render d'un tram complex a la resolució del proxy (360p, ultrafast,
 *        sense àudio: l'editor hi posa el seu) a una memòria cau per projecte
 *        `cache/trams/<clau>.mp4`; la clau inclou clauRender(edició, format,
 *        revisions) i el tram, així que editar-lo l'invalida.
 * Mateix planificador i filtres que l'exportació (finestra), amb els pre-renders
 * (P3) i el camí GL (P6).
 */

import { createHash } from "crypto";
import { existsSync } from "fs";
import fs from "fs/promises";
import path from "path";
import { prisma } from "../../prisma";
import { resolvePhysicalPath } from "../../drive-storage";
import type { FormatClip } from "../base";
import { clauRender, parseEdicio, vistaSequencia, type Edicio } from "../edicio";
import { dirProjecte, marcaDe, revisionsRecursos } from "../db";
import { duradaProjecte } from "../temps";
import { argsRender, construeixFiltre } from "./filtres";
import { SELECT_RECURS_RENDER, entornRender, escriuAuxiliars, executa, ffmpegBin, recursMeta, recursosNecessaris, ESCALA_PREVISUALITZACIO } from "./feina";
import { preparaRenderGl } from "./finestres-gl";
import { ErrorRender, planificaRender, type EntornRender } from "./planificador";
import { clipsAPrerenderitzar, preparaPrerenders } from "./prerender";

export const LIMITS_ESPECIALS = { gif: 15, "mp4-mut": 120, tram: 30 } as const;

interface Context {
  edicio: Edicio;
  marca: ReturnType<typeof marcaDe> | null;
  entorn: EntornRender;
  metes: Map<string, ReturnType<typeof recursMeta>>;
  rev: Record<string, number>;
  tmp: string;
}

async function context(projecteId: string, opcions: { proxy: boolean; sequenciaId?: string | null; tmp: string }): Promise<Context> {
  const p = await prisma.videoProjecte.findUnique({ where: { id: projecteId }, select: { edicio: true, marca: { select: { dades: true } } } });
  if (!p) throw new ErrorRender("Projecte no trobat");
  let edicio = parseEdicio(p.edicio);
  if (opcions.sequenciaId) edicio = vistaSequencia(edicio, opcions.sequenciaId);
  const marca = p.marca ? marcaDe(p.marca.dades) : null;
  const recursos = await prisma.videoRecurs.findMany({ where: { id: { in: recursosNecessaris(edicio, marca) } }, select: SELECT_RECURS_RENDER });
  const entorn = entornRender(recursos.filter((r) => r.estat === "LLEST" || r.estat === "AMPLIANT"), opcions.tmp, { proxy: opcions.proxy });
  return { edicio, marca, entorn, metes: new Map(recursos.map((r) => [r.id, recursMeta(r)])), rev: revisionsRecursos(edicio, recursos), tmp: opcions.tmp };
}

async function prepara(c: Context, format: FormatClip, escala: number, signal?: AbortSignal): Promise<Edicio> {
  let e = c.edicio;
  if (clipsAPrerenderitzar(e).length) {
    const pre = await preparaPrerenders(e, { dirTmp: c.tmp, format, escala, recursos: c.metes, entorn: c.entorn, signal });
    c.entorn.prerender = (id) => pre.get(id) ?? null;
  }
  e = await preparaRenderGl(e, c.metes, c.entorn, { format, escala, marca: c.marca, dirTmp: path.join(c.tmp, "gl"), signal });
  return e;
}

function tmpDe(projecteId: string, nom: string): string {
  return resolvePhysicalPath(path.posix.join(dirProjecte(projecteId), "tmp", `${nom}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`));
}

// ─── F11 ──────────────────────────────────────────────────────────────────────

export interface OpcionsEspecial {
  projecteId: string;
  tipus: "png" | "gif" | "mp4-mut";
  format: FormatClip;
  de: number;
  a?: number;
  sequenciaId?: string | null;
  signal?: AbortSignal;
}

export interface ResultatEspecial {
  buffer: Buffer;
  mime: string;
  extensio: string;
}

/** Renderitza una exportació especial (≤ 15 s de GIF, ≤ 120 s de clip mut). */
export async function renderitzaEspecial(o: OpcionsEspecial): Promise<ResultatEspecial> {
  const tmp = tmpDe(o.projecteId, `especial-${o.tipus}`);
  try {
    await fs.mkdir(tmp, { recursive: true });
    const c = await context(o.projecteId, { proxy: false, sequenciaId: o.sequenciaId, tmp });
    const D = duradaProjecte(c.edicio);
    const fps = c.edicio.fps || 30;
    const de = Math.max(0, Math.min(o.de, Math.max(0, D - 1 / fps)));
    const maxim = o.tipus === "gif" ? LIMITS_ESPECIALS.gif : o.tipus === "mp4-mut" ? LIMITS_ESPECIALS["mp4-mut"] : 1 / fps;
    const a = o.tipus === "png" ? de + 1 / fps : Math.min(D, o.a ?? de + 3, de + maxim);
    if (a - de < 1 / fps) throw new ErrorRender("El tram és buit");
    const escala = o.tipus === "gif" ? 0.5 : 1;
    const e = await prepara(c, o.format, escala, o.signal);
    const gr = planificaRender(e, c.metes, c.entorn, { format: o.format, escala, marca: c.marca, finestra: { de, a }, senseAudio: true });
    const f = construeixFiltre(gr, c.entorn);
    const sortida = path.join(tmp, `sortida.${o.tipus === "mp4-mut" ? "mp4" : o.tipus}`);
    let args: string[];
    if (o.tipus === "png") {
      const script = await escriuAuxiliars(tmp, f);
      args = argsRender(gr, f, { sortida: "-", mode: "png", filtreScript: script });
      const { buffer } = await executa(ffmpegBin(), args, { signal: o.signal, binari: true, timeoutMs: 60_000 });
      if (!buffer || buffer.length < 100) throw new ErrorRender("ffmpeg no ha generat el fotograma");
      return { buffer, mime: "image/png", extensio: "png" };
    }
    if (o.tipus === "gif") {
      const w = Math.min(480, gr.W);
      const gif = `${f.filtre};\n[${f.vout}]fps=12,scale=${w}:-2:flags=lanczos,split[gifa][gifb];[gifa]palettegen=stats_mode=diff:max_colors=192[gifp];[gifb][gifp]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle[gif]`;
      const script = await escriuAuxiliars(tmp, { filtre: gif, auxiliars: f.auxiliars });
      args = ["-hide_banner", "-nostdin", "-loglevel", "error", "-y", ...gr.entrades.flatMap((x) => x.args), "-filter_complex_script", script, "-map", "[gif]", "-loop", "0", sortida];
    } else {
      const script = await escriuAuxiliars(tmp, f);
      args = argsRender(gr, f, { sortida, mode: "mp4", preset: "veryfast", crf: 20, filtreScript: script });
      args = args.filter((x, i) => !(x === "-progress" || args[i - 1] === "-progress"));
    }
    await executa(ffmpegBin(), args, { signal: o.signal, nice: true, timeoutMs: Math.round((10 * (a - de) + 60) * 1000) });
    return { buffer: await fs.readFile(sortida), mime: o.tipus === "gif" ? "image/gif" : "video/mp4", extensio: o.tipus === "gif" ? "gif" : "mp4" };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => null);
  }
}

// ─── F14: previsualització renderitzada de trams ──────────────────────────────

export interface OpcionsTram {
  projecteId: string;
  format: FormatClip;
  de: number;
  a: number;
  sequenciaId?: string | null;
  signal?: AbortSignal;
}

export function dirTrams(projecteId: string): string {
  return resolvePhysicalPath(path.posix.join(dirProjecte(projecteId), "cache", "trams"));
}

export function camiTram(projecteId: string, clau: string): string | null {
  if (!/^[a-f0-9]{24}$/.test(clau)) return null;
  return path.join(dirTrams(projecteId), `${clau}.mp4`);
}

/** Clau del tram (canvia si canvia qualsevol cosa que afecti el render o el tram) */
export function clauTram(e: Edicio, format: FormatClip, rev: Record<string, number>, de: number, a: number, sequenciaId?: string | null): string {
  return createHash("sha1").update(`${clauRender(e, format, rev)}|${sequenciaId ?? ""}|${de.toFixed(3)}|${a.toFixed(3)}|${ESCALA_PREVISUALITZACIO}`).digest("hex").slice(0, 24);
}

/** Renderitza (o reaprofita) el tram. Retorna la clau i el tram efectiu. */
export async function renderitzaTram(o: OpcionsTram): Promise<{ clau: string; de: number; a: number; reutilitzat: boolean }> {
  const tmp = tmpDe(o.projecteId, "tram");
  try {
    await fs.mkdir(tmp, { recursive: true });
    const c = await context(o.projecteId, { proxy: true, sequenciaId: null, tmp });
    if (o.sequenciaId) c.edicio = vistaSequencia(c.edicio, o.sequenciaId);
    const D = duradaProjecte(c.edicio);
    const de = Math.max(0, Math.min(o.de, D));
    const a = Math.min(D, o.a, de + LIMITS_ESPECIALS.tram);
    if (a - de < 0.1) throw new ErrorRender("El tram és massa curt");
    const clau = clauTram(c.edicio, o.format, c.rev, de, a, o.sequenciaId);
    const desti = camiTram(o.projecteId, clau)!;
    if (existsSync(desti)) {
      const ara = new Date();
      await fs.utimes(desti, ara, ara).catch(() => null);
      return { clau, de, a, reutilitzat: true };
    }
    const e = await prepara(c, o.format, ESCALA_PREVISUALITZACIO, o.signal);
    const gr = planificaRender(e, c.metes, c.entorn, { format: o.format, escala: ESCALA_PREVISUALITZACIO, marca: c.marca, finestra: { de, a }, senseAudio: true });
    const f = construeixFiltre(gr, c.entorn);
    const script = await escriuAuxiliars(tmp, f);
    const sortida = path.join(tmp, "tram.mp4");
    const args = argsRender(gr, f, { sortida, mode: "mp4", preset: "ultrafast", crf: 28, filtreScript: script }).filter((x, i, xs) => !(x === "-progress" || xs[i - 1] === "-progress"));
    // GOP d'un fotograma cada 0,5 s: el visor hi salta sovint
    args.splice(args.indexOf("-g") + 1, 1, String(Math.max(1, Math.round((e.fps || 30) / 2))));
    await executa(ffmpegBin(), args, { signal: o.signal, nice: true, timeoutMs: Math.round((8 * (a - de) + 60) * 1000) });
    await fs.mkdir(dirTrams(o.projecteId), { recursive: true });
    await fs.rename(sortida, desti);
    await netejaTrams(o.projecteId);
    return { clau, de, a, reutilitzat: false };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => null);
  }
}

/** Conserva els 12 trams més recents del projecte */
export async function netejaTrams(projecteId: string, max = 12): Promise<void> {
  const dir = dirTrams(projecteId);
  const fitxers = await fs.readdir(dir).catch(() => [] as string[]);
  const amb = await Promise.all(fitxers.filter((f) => f.endsWith(".mp4")).map(async (f) => ({ f, t: (await fs.stat(path.join(dir, f)).catch(() => null))?.mtimeMs ?? 0 })));
  for (const x of amb.sort((a, b) => b.t - a.t).slice(max)) await fs.unlink(path.join(dir, x.f)).catch(() => null);
}
