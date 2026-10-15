/**
 * Altaveu v2 — feina de render d'una exportació (paquet B; docs/altaveu/v2-pla.md §9).
 * NOMÉS servidor.
 *
 *   VideoExport (edició congelada) + recursos LLEST + marca
 *     → planificaRender (planificador.ts) → construeixFiltre (filtres.ts)
 *     → ffmpeg (nice, -progress) → MP4 + SRT + pòster + capítols
 *   PENDENT → RENDERITZANT → COMPLETAT | ERROR (CANCELLAT des de l'API)
 *
 * Fitxers (relatius a DRIVE_ROOT_PATH):
 *   altaveu/projectes/<projecteId>/exports/<exportId>.{mp4,srt,jpg}
 *   altaveu/projectes/<projecteId>/tmp/exp-<exportId>-<ts>/  (ASS, sendcmd, filtre; s'esborra sempre)
 *
 * Variables d'entorn: ALTAVEU_FFMPEG_THREADS (0) · ALTAVEU_NICE (10) ·
 * ALTAVEU_PRESET (veryfast) · ALTAVEU_MIN_LLIURE_GB (10) · ALTAVEU_FONTS_DIR ·
 * FFMPEG_PATH · i els límits de planificador.ts (ALTAVEU_MAX_DURADA, …).
 */

import { spawn } from "child_process";
import { enllacVideoPle } from "../../municipi-plens";
import fs from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../prisma";
import { logger } from "../../logger";
import { notify } from "../../notificacions";
import { resolvePhysicalPath } from "../../drive-storage";
import { parseProgresFfmpeg } from "../../parlament-transcripcio-ia-core";
import { esFormat, type FormatClip } from "../base";
import { PRESETS_EXPORT, codiEmoji, esPresetExportId } from "../cataleg";
import { parseEdicioV2, recursosDe, type Edicio, type MarcaV2 } from "../edicio";
import type { RecursMeta } from "../escena";
import { dirProjecte, hashRenderV2, marcaDe, revisionsRecursos, urlProjecte } from "../db";
import { capitolsDe, cuesSubtitols, ffmetadata, srtV2 } from "./ass";
import { argsRender, construeixFiltre } from "./filtres";
import { camiInformeSonoritat, desaInformeSonoritat, mesuraPrimeraPassada } from "../audio/sonoritat-server";
import { camiManifest, finalitzaProcedencia, preparaProcedencia } from "./procedencia";
import { clipsAPrerenderitzar, preparaPrerenders } from "./prerender";
import { preparaActiusRender } from "../grafics/actius-server";
import { preparaRenderGl } from "./finestres-gl";
import { desfesRecursosGl } from "./efectes-gl";
import { renderitzaPerTrossos } from "./trossos";
import { ErrorRender, planificaRender, type EntornRender } from "./planificador";

export interface OpcionsRender {
  /** S'avorta en cancel·lar l'exportació o aturar el servidor */
  signal?: AbortSignal;
  /** Intent (1 = el primer) per als reintents */
  intent?: number;
}

// ─── Configuració ─────────────────────────────────────────────────────────────

function numEnv(name: string, def: number, min: number, max: number): number {
  const v = Number(process.env[name] ?? "");
  return process.env[name]?.trim() && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
}

export interface AltaveuConfig {
  concPreparar: number;
  concRender: number;
  threads: number;
  nice: number;
  preset: string;
  retencioFontDies: number;
  retencioExportDies: number;
  retencioPrevisualitzacioDies: number;
  minLliureGb: number;
  fontsDir: string | null;
  publicDir: string;
}

export function altaveuConfig(): AltaveuConfig {
  return {
    concPreparar: Math.round(numEnv("ALTAVEU_CONCURRENCIA_PREPARAR", numEnv("ALTAVEU_CONCURRENCIA_DESCARREGA", 2, 1, 4), 1, 4)),
    concRender: Math.round(numEnv("ALTAVEU_CONCURRENCIA_RENDER", 1, 1, 3)),
    threads: Math.round(numEnv("ALTAVEU_FFMPEG_THREADS", 0, 0, 16)),
    nice: Math.round(numEnv("ALTAVEU_NICE", 10, 0, 19)),
    preset: /^(ultrafast|superfast|veryfast|faster|fast|medium|slow|slower|veryslow)$/.test(process.env.ALTAVEU_PRESET ?? "") ? process.env.ALTAVEU_PRESET! : "veryfast",
    retencioFontDies: numEnv("ALTAVEU_FONT_RETENCIO_DIES", 14, 1, 365),
    retencioExportDies: numEnv("ALTAVEU_EXPORT_RETENCIO_DIES", 60, 1, 3650),
    retencioPrevisualitzacioDies: numEnv("ALTAVEU_PREVISUALITZACIO_RETENCIO_DIES", 2, 1, 60),
    minLliureGb: numEnv("ALTAVEU_MIN_LLIURE_GB", 10, 0, 100_000),
    fontsDir: primerExistent([process.env.ALTAVEU_FONTS_DIR, "/app/public/fonts/altaveu", path.join(process.cwd(), "public", "fonts", "altaveu")]),
    publicDir: primerExistent(["/app/public", path.join(process.cwd(), "public")]) ?? path.join(process.cwd(), "public"),
  };
}

function primerExistent(cs: Array<string | undefined>): string | null {
  for (const c of cs) if (c && existsSync(c)) return c;
  return null;
}

// ─── Processos ────────────────────────────────────────────────────────────────

export class Cancellat extends Error {
  constructor() {
    super("Cancel·lat");
  }
}

export function ffmpegBin(): string {
  return process.env.FFMPEG_PATH || "ffmpeg";
}

let senseNice = false;

export interface OpcionsProces {
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Línies de stdout (-progress pipe:1) */
  onLine?: (line: string) => void;
  /** Recull stdout sencer en un Buffer (PNG) */
  binari?: boolean;
  /** Prioritat baixa (nice) */
  nice?: boolean;
}

/** Executa un procés (opcionalment amb `nice -n`) i en retorna stdout. */
export function executa(bin: string, args: string[], op: OpcionsProces = {}): Promise<{ stdout: string; buffer: Buffer | null }> {
  const n = altaveuConfig().nice;
  const ambNice = !!op.nice && n > 0 && !senseNice;
  return new Promise((resolve, reject) => {
    if (op.signal?.aborted) return reject(new Cancellat());
    const child = ambNice ? spawn("nice", ["-n", String(n), bin, ...args], { stdio: ["ignore", "pipe", "pipe"] }) : spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    const chunks: Buffer[] = [];
    let stderr = "";
    let buf = "";
    let fallat = false;
    let temps = false;
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(() => {
      temps = true;
      kill();
    }, op.timeoutMs ?? 3 * 3600_000);
    op.signal?.addEventListener("abort", kill, { once: true });
    child.stdout.on("data", (d: Buffer) => {
      if (op.binari) {
        chunks.push(d);
        return;
      }
      const s = d.toString();
      if (stdout.length < 2_000_000) stdout += s;
      if (op.onLine) {
        buf += s;
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? "";
        lines.forEach(op.onLine);
      }
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-4000);
    });
    child.on("error", (err) => {
      fallat = true;
      clearTimeout(timer);
      op.signal?.removeEventListener("abort", kill);
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        if (ambNice) {
          senseNice = true;
          return executa(bin, args, op).then(resolve, reject);
        }
        return reject(new Error(`No s'ha trobat ${path.basename(bin)} al servidor`));
      }
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      op.signal?.removeEventListener("abort", kill);
      if (fallat) return;
      if (op.signal?.aborted) return reject(new Cancellat());
      if (temps) return reject(new Error("ffmpeg ha superat el temps màxim"));
      if (code === 0) return resolve({ stdout, buffer: op.binari ? Buffer.concat(chunks) : null });
      const linia = stderr.trim().split("\n").filter(Boolean).slice(-2).join(" · ");
      reject(new Error(`${path.basename(bin)} ha fallat (codi ${code}): ${linia.slice(0, 400)}`));
    });
  });
}

/** Espai lliure (GB) al disc de DRIVE_ROOT_PATH, o null si no es pot saber. */
export async function espaiLliureGb(): Promise<number | null> {
  try {
    const s = await fs.statfs(resolvePhysicalPath("."));
    return (Number(s.bavail) * Number(s.bsize)) / 1024 ** 3;
  } catch {
    return null;
  }
}

function progresThrottle(fn: (pct: number) => Promise<unknown>): (pct: number) => void {
  let ultim = -1;
  let ultimaEscriptura = 0;
  return (pct) => {
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    const ara = Date.now();
    if (p === ultim || (ara - ultimaEscriptura < 1500 && p < 100)) return;
    ultim = p;
    ultimaEscriptura = ara;
    void fn(p).catch(() => null);
  };
}

// ─── Recursos i entorn ────────────────────────────────────────────────────────

export const SELECT_RECURS_RENDER = {
  id: true,
  tipus: true,
  estat: true,
  amplada: true,
  alcada: true,
  fps: true,
  fitxerOffset: true,
  origenInici: true,
  origenFi: true,
  durada: true,
  parla: true,
  teAudio: true,
  fontPath: true,
  proxyPath: true,
  fitxerRevisio: true,
} satisfies Prisma.VideoRecursSelect;

export type RecursRender = Prisma.VideoRecursGetPayload<{ select: typeof SELECT_RECURS_RENDER }>;

export function recursMeta(r: RecursRender): RecursMeta {
  const parla = Array.isArray(r.parla) ? (r.parla as Array<[number, number]>) : null;
  return {
    id: r.id,
    tipus: r.tipus as RecursMeta["tipus"],
    amplada: r.amplada ?? 0,
    alcada: r.alcada ?? 0,
    fps: r.fps,
    fitxerOffset: r.fitxerOffset,
    origenInici: r.origenInici,
    origenFi: r.origenFi,
    durada: r.durada,
    parla,
  };
}

/** Ids dels recursos que necessita el render (edició + marca). */
export function recursosNecessaris(e: Edicio, marca: MarcaV2 | null): string[] {
  const s = new Set(recursosDe(e));
  if (marca) {
    if (e.marca.logo && marca.logoRecursId) s.add(marca.logoRecursId);
    if (e.marca.intro && marca.introRecursId) s.add(marca.introRecursId);
    if (e.marca.outro && marca.outroRecursId) s.add(marca.outroRecursId);
  }
  return Array.from(s).sort();
}

/**
 * Entorn de render: camins absoluts dels fitxers. Amb `proxy`, els vídeos es
 * llegeixen del proxy de 540p (previsualització exacta): el retall és en
 * fraccions de la font, així que la geometria no canvia.
 */
export function entornRender(recursos: RecursRender[], dirTmp: string, opcions: { proxy?: boolean } = {}): EntornRender {
  const cfg = altaveuConfig();
  const mapa = new Map(recursos.map((r) => [r.id, r]));
  return {
    fitxer: (id) => {
      const r = mapa.get(id);
      const rel = r ? (opcions.proxy && r.tipus === "VIDEO" && r.proxyPath ? r.proxyPath : r.fontPath) : null;
      if (!rel) return null;
      const abs = resolvePhysicalPath(rel);
      return existsSync(abs) ? abs : null;
    },
    teAudio: (id) => mapa.get(id)?.teAudio !== false,
    fitxerAdhesiu: (emoji) => {
      const abs = path.join(cfg.publicDir, "altaveu", "adhesius", `${codiEmoji(emoji)}.png`);
      return existsSync(abs) ? abs : null;
    },
    lutsDir: path.join(cfg.publicDir, "altaveu", "luts"),
    fontsDir: cfg.fontsDir,
    dirTmp,
  };
}

/** Escriu els fitxers auxiliars i el filtre (-filter_complex_script). */
export async function escriuAuxiliars(dirTmp: string, f: { filtre: string; auxiliars: Array<{ cami: string; contingut: string }> }): Promise<string> {
  await fs.mkdir(dirTmp, { recursive: true });
  for (const a of f.auxiliars) await fs.writeFile(a.cami, a.contingut, "utf8");
  const script = path.join(dirTmp, "filtre.txt");
  await fs.writeFile(script, f.filtre, "utf8");
  return script;
}

// ─── Estat a la BD ────────────────────────────────────────────────────────────

async function actualitzarExport(id: string, data: Prisma.VideoExportUpdateManyMutationInput): Promise<boolean> {
  const r = await prisma.videoExport.updateMany({ where: { id, estat: { in: ["PENDENT", "RENDERITZANT"] } }, data });
  return r.count > 0;
}

export async function esborrarFitxersExport(e: { path: string | null; srtPath: string | null; posterPath: string | null }): Promise<void> {
  await Promise.all(
    // v3 (G6): el manifest de procedència viu al costat de l'MP4 (<id>.manifest.json)
    [e.path, e.srtPath, e.posterPath, e.path ? camiManifest(e.path) : null, e.path ? camiInformeSonoritat(e.path) : null].filter((x): x is string => !!x).map((rel) => fs.unlink(resolvePhysicalPath(rel)).catch(() => null)),
  );
}

/** Escala de la previsualització exacta: 360 px al costat curt. */
export const ESCALA_PREVISUALITZACIO = 360 / 1080;

// ─── Render ───────────────────────────────────────────────────────────────────

/** Renderitza VideoExport `exportId` (MP4, SRT, pòster i capítols) i n'actualitza l'estat. */
export async function renderitzarExport(exportId: string, opcions: OpcionsRender = {}): Promise<void> {
  const exp = await prisma.videoExport.findUnique({
    where: { id: exportId },
    include: {
      projecte: {
        select: {
          id: true,
          titol: true,
          exportarEnLlest: true,
          espaiMunicipalId: true,
          espaiMunicipal: { select: { slug: true } },
          marca: { select: { dades: true } },
          ple: { select: { titol: true, dataPle: true, youtubeId: true, youtubeUrl: true, font: true } },
        },
      },
    },
  });
  if (!exp || !["PENDENT", "RENDERITZANT"].includes(exp.estat)) return;
  const signal = opcions.signal ?? new AbortController().signal;
  const previsualitzacio = exp.tipus === "PREVISUALITZACIO";
  const cfg = altaveuConfig();
  const t0 = Date.now();
  const tmpRel = path.posix.join(dirProjecte(exp.projecteId), "tmp", `exp-${exportId}-${Date.now()}`);
  const tmpAbs = resolvePhysicalPath(tmpRel);
  try {
    if (!esFormat(exp.format)) throw new ErrorRender("Format desconegut");
    const format: FormatClip = exp.format;
    let edicio: Edicio;
    try {
      edicio = parseEdicioV2(exp.edicio);
    } catch {
      throw new ErrorRender("L'edició d'aquesta exportació no és vàlida");
    }
    const marca = exp.projecte.marca ? marcaDe(exp.projecte.marca.dades) : null;
    const ids = recursosNecessaris(edicio, marca);
    const recursos = await prisma.videoRecurs.findMany({ where: { id: { in: ids } }, select: SELECT_RECURS_RENDER });
    const perId = new Map(recursos.map((r) => [r.id, r]));
    const deEdicio = recursosDe(edicio);
    for (const id of deEdicio) if (!perId.has(id)) throw new ErrorRender("Algun mitjà del projecte s'ha eliminat");
    const noLlestos = recursos.filter((r) => deEdicio.includes(r.id) && r.estat !== "LLEST");
    if (noLlestos.length) {
      if (noLlestos.every((r) => ["PENDENT", "DESCARREGANT", "PREPARANT", "AMPLIANT"].includes(r.estat))) {
        // Encara s'estan preparant: l'exportació es tornarà a crear quan tots siguin LLEST (D → encuaExportarEnLlest)
        const actuals = Array.isArray(exp.projecte.exportarEnLlest) ? (exp.projecte.exportarEnLlest as Array<{ format: string; preset: string; sequenciaId?: string | null }>) : [];
        const seq = exp.sequenciaId ?? null;
        if (!previsualitzacio && !actuals.some((s) => s.format === exp.format && s.preset === exp.preset && (s.sequenciaId ?? null) === seq)) {
          await prisma.videoProjecte.update({ where: { id: exp.projecteId }, data: { exportarEnLlest: [...actuals, { format: exp.format, preset: exp.preset, ...(seq ? { sequenciaId: seq } : {}), ...(exp.lotId ? { lotId: exp.lotId } : {}) }] } });
        }
        await prisma.videoExport.deleteMany({ where: { id: exportId, estat: "PENDENT" } });
        return;
      }
      throw new ErrorRender("Algun mitjà no està disponible: torna'l a preparar o restaura'l abans d'exportar");
    }
    const lliure = await espaiLliureGb();
    if (lliure !== null && lliure < Math.min(1, cfg.minLliureGb)) throw new ErrorRender("No hi ha prou espai al disc del servidor");

    // Revisions actuals dels fitxers: fixen el hash amb què es renderitza de debò
    const rev = revisionsRecursos(edicio, recursos);
    const edicioHash = hashRenderV2(edicio, format, rev);
    if (!(await actualitzarExport(exportId, { estat: "RENDERITZANT", progres: 1, fase: `Preparant el render ${format}`, error: null, intents: Math.max(exp.intents, opcions.intent ?? 0) }))) throw new Cancellat();

    const preset = esPresetExportId(exp.preset) ? PRESETS_EXPORT[exp.preset] : PRESETS_EXPORT.web;
    const titol = exp.projecte.titol || exp.projecte.ple?.titol || "Vídeo";
    const entorn = entornRender(recursos, tmpAbs, { proxy: previsualitzacio });
    const metes = new Map(recursos.map((r) => [r.id, recursMeta(r)]));
    // v3 (P5, E3/E11): fonts i Lottie pujats (pintors per CPU i fontsdir de libass)
    const fontsDirP5 = await preparaActiusRender(edicio, marca, tmpAbs, entorn.fontsDir, { espaiMunicipalId: exp.projecte.espaiMunicipalId });
    if (fontsDirP5) entorn.fontsDir = fontsDirP5;
    // v3: pre-renders dels clips del registre en mode «prerender» (seqüències niades, Lottie…)
    const prerenders = async (eGl: Edicio) => {
      if (!clipsAPrerenderitzar(eGl).length) return;
      await fs.mkdir(tmpAbs, { recursive: true });
      // P3: memòria cau per projecte (rampes, revers i seqüències niades es reutilitzen entre exportacions)
      const dirCache = resolvePhysicalPath(path.posix.join(dirProjecte(exp.projecteId), "cache", "prerender"));
      const pre = await preparaPrerenders(eGl, { dirTmp: tmpAbs, format, escala: previsualitzacio ? ESCALA_PREVISUALITZACIO : 1, recursos: metes, entorn, signal, dirCache });
      entorn.prerender = (id) => pre.get(id) ?? null;
    };
    // v3 (P6): efectes GL de la biblioteca → pre-renders → finestres de les transicions GL (altaveu-gl; reserva si no hi és)
    const edicioPreGl = edicio;
    edicio = await preparaRenderGl(edicio, metes, entorn, { format, escala: previsualitzacio ? ESCALA_PREVISUALITZACIO : 1, marca, dirTmp: path.join(tmpAbs, "gl"), signal, prerenders });
    const gr = planificaRender(edicio, metes, entorn, {
      format,
      escala: previsualitzacio ? ESCALA_PREVISUALITZACIO : 1,
      marca,
      titol,
    });
    // v3 (D9, P4): loudnorm en dues passades (la primera només mesura l'àudio)
    const loudnorm = previsualitzacio ? null : await mesuraPrimeraPassada(gr, entorn, { bin: ffmpegBin(), dirTmp: tmpAbs, signal });
    const filtre = construeixFiltre(gr, entorn, { loudnorm });
    const script = await escriuAuxiliars(tmpAbs, filtre);
    const capitols = previsualitzacio ? [] : capitolsDe(gr.edicio);
    let capitolsPath: string | null = null;
    if (capitols.length) {
      capitolsPath = path.join(tmpAbs, "capitols.ffmeta");
      await fs.writeFile(capitolsPath, ffmetadata(capitols, gr.durada, titol), "utf8");
    }
    const ple = exp.projecte.ple;
    const comentari = ple ? [ple.titol, ple.dataPle?.toISOString().slice(0, 10), ple.youtubeId ? enllacVideoPle(ple) : null].filter(Boolean).join(" · ") : undefined;
    // v3 (G6, P7): procedència → metadades de l'MP4 i manifest JSON al costat
    // Els clips amb efectes GL apunten a recursos sintètics (gl-<clip>): la procedència és la del recurs original
    const proc = previsualitzacio ? null : await preparaProcedencia({ id: exp.id, projecteId: exp.projecteId, autorId: exp.autorId, format }, titol, { ...gr, edicio: desfesRecursosGl(gr.edicio, edicioPreGl) }).catch((err) => {
      logger.warn({ err: String(err), exportId }, "[altaveu] No s'ha pogut preparar la procedència");
      return null;
    });
    const sortidaTmp = path.join(tmpAbs, "render.mp4");
    const args = argsRender(gr, filtre, {
      sortida: sortidaTmp,
      mode: "mp4",
      preset: previsualitzacio ? "ultrafast" : cfg.preset,
      crf: previsualitzacio ? 30 : preset.crf,
      bitrateMax: previsualitzacio ? null : preset.bitrateMax,
      audioKbps: previsualitzacio ? 96 : preset.audioKbps,
      threads: cfg.threads,
      metadades: proc ? proc.metadades : { titol, comentari },
      capitols: capitolsPath,
      filtreScript: script,
    });
    await actualitzarExport(exportId, { fase: `Renderitzant ${format} · 0%` });
    const progres = progresThrottle((pct) => actualitzarExport(exportId, { progres: Math.min(97, Math.max(1, pct)), fase: `Renderitzant ${format} · ${pct}%` }));
    // v3 (F1, P6): trossos en paral·lel + concat sense recodificar (render/trossos.ts); si no s'aplica, una passada
    const perTrossos = await renderitzaPerTrossos({ edicio, recursos: metes, entorn, pla: { format, escala: previsualitzacio ? ESCALA_PREVISUALITZACIO : 1, marca, titol }, gr, opcionsFiltre: { loudnorm }, sortida: { sortida: sortidaTmp, mode: "mp4", preset: previsualitzacio ? "ultrafast" : cfg.preset, crf: previsualitzacio ? 30 : preset.crf, bitrateMax: previsualitzacio ? null : preset.bitrateMax, audioKbps: previsualitzacio ? 96 : preset.audioKbps, metadades: proc ? proc.metadades : { titol, comentari }, capitols: capitolsPath }, dirTmp: tmpAbs, bin: ffmpegBin(), executa, parseProgres: parseProgresFfmpeg, onProgres: progres, signal });
    if (!perTrossos) {
      await executa(ffmpegBin(), args, {
        signal,
        nice: true,
        timeoutMs: Math.round((12 * gr.durada + 60) * 1000),
        onLine: (l) => {
          const s = parseProgresFfmpeg(l);
          if (s !== null) progres((s / gr.durada) * 100);
        },
      });
    }
    const st = await fs.stat(sortidaTmp).catch(() => null);
    if (!st || st.size < 1000) throw new Error("ffmpeg no ha generat el vídeo");

    // Pòster (fotograma a 1/3 de la durada), subtítols tancats i capítols
    const teSrt = cuesSubtitols(gr.edicio).length > 0;
    if (!previsualitzacio) {
      await executa(ffmpegBin(), ["-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-ss", (gr.durada / 3).toFixed(3), "-i", sortidaTmp, "-frames:v", "1", "-vf", "scale=-2:640", "-q:v", "4", "-update", "1", path.join(tmpAbs, "poster.jpg")], { signal, timeoutMs: 120_000 }).catch((err) => {
        if (err instanceof Cancellat) throw err;
      });
      if (teSrt) await fs.writeFile(path.join(tmpAbs, "subtitols.srt"), srtV2(gr.edicio), "utf8");
    }

    const exportsRel = path.posix.join(dirProjecte(exp.projecteId), "exports");
    // ensureDir crea el directori PARE del camí: cal crear exports/ mateix abans del rename
    await fs.mkdir(resolvePhysicalPath(exportsRel), { recursive: true });
    const mp4 = path.posix.join(exportsRel, `${exportId}.mp4`);
    const jpg = path.posix.join(exportsRel, `${exportId}.jpg`);
    const srt = path.posix.join(exportsRel, `${exportId}.srt`);
    await fs.rename(sortidaTmp, resolvePhysicalPath(mp4));
    const teJpg = existsSync(path.join(tmpAbs, "poster.jpg"));
    if (teJpg) await fs.rename(path.join(tmpAbs, "poster.jpg"), resolvePhysicalPath(jpg));
    const teSrtFitxer = existsSync(path.join(tmpAbs, "subtitols.srt"));
    if (teSrtFitxer) await fs.rename(path.join(tmpAbs, "subtitols.srt"), resolvePhysicalPath(srt));
    const procFinal = proc ? await finalitzaProcedencia(proc.manifest, mp4, resolvePhysicalPath).catch(() => null) : null;
    // v3 (D3, P4): informe de sonoritat de l'MP4 (ebur128) al costat: <id>.sonoritat.json
    if (!previsualitzacio) await desaInformeSonoritat(ffmpegBin(), resolvePhysicalPath(mp4), gr.edicio.audioMaster, { signal, durada: gr.durada });

    const ok = await actualitzarExport(exportId, {
      estat: "COMPLETAT",
      progres: 100,
      fase: null,
      error: null,
      path: mp4,
      srtPath: teSrtFitxer ? srt : null,
      posterPath: teJpg ? jpg : null,
      capitols: capitols.length ? (capitols as unknown as Prisma.InputJsonValue) : undefined,
      mida: st.size,
      durada: Math.round(gr.durada * 1000) / 1000,
      amplada: gr.W,
      alcada: gr.H,
      renderMs: Date.now() - t0,
      completatAt: new Date(),
      edicioHash,
      recursosRevisio: rev,
      ...(procFinal ?? {}),
    });
    if (!ok) {
      await esborrarFitxersExport({ path: mp4, srtPath: teSrtFitxer ? srt : null, posterPath: teJpg ? jpg : null });
      throw new Cancellat();
    }
    logger.info({ exportId, format, ms: Date.now() - t0, mida: st.size, cost: gr.cost }, "[altaveu] Exportació completada");
    if (!previsualitzacio) await notificarExport(exportId, "ok");
  } catch (err) {
    if (err instanceof Cancellat || signal.aborted) return;
    const missatge = (err instanceof Error ? err.message : String(err)).slice(0, 1000);
    logger.warn({ err: missatge, exportId }, "[altaveu] Error renderitzant");
    if (await actualitzarExport(exportId, { estat: "ERROR", fase: null, error: missatge })) {
      if (!previsualitzacio) await notificarExport(exportId, "error");
    }
  } finally {
    await fs.rm(tmpAbs, { recursive: true, force: true }).catch(() => null);
  }
}

// ─── Notificacions ────────────────────────────────────────────────────────────

async function notificarExport(exportId: string, resultat: "ok" | "error"): Promise<void> {
  try {
    const e = await prisma.videoExport.findUnique({
      where: { id: exportId },
      select: { format: true, error: true, autorId: true, projecte: { select: { id: true, titol: true, propietariId: true, espaiMunicipal: { select: { slug: true } } } } },
    });
    const dest = e?.autorId ?? e?.projecte.propietariId;
    if (!e || !dest) return;
    const u = await prisma.user.findUnique({ where: { id: dest }, select: { municipiOnly: true } });
    const nom = e.projecte.titol || "projecte";
    await notify([dest], {
      tipus: "ALTAVEU",
      titol: resultat === "ok" ? `Vídeo exportat (${e.format}): ${nom}` : `No s'ha pogut exportar el vídeo (${e.format}): ${nom}`,
      cos: resultat === "error" ? e.error : null,
      url: urlProjecte(e.projecte, { municipiOnly: u?.municipiOnly ?? false }),
      entitatId: e.projecte.id,
    });
  } catch (err) {
    logger.warn({ err: String(err), exportId }, "[altaveu] No s'ha pogut notificar l'exportació");
  }
}

