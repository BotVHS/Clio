/**
 * Còpia local (MP4) dels vídeos del Ple i de les comissions del Canal Parlament
 * al Drive. NOMÉS servidor.
 *
 * Cada vídeo de sessió (ParlamentSessioVideo) es descarrega de l'HLS del Canal
 * amb ffmpeg sense recodificar (còpia dels fluxos, `+faststart`) i es desa a
 * l'Espai Comú del Drive, dins de DRIVE_ROOT_PATH/<PARLAMENT_VIDEOS_DIR> (per
 * defecte /app/storage/drive/parlament):
 *
 *   Parlament › Plens › 2026 › 10 - Octubre › 2026-10-07 - … [id].mp4
 *   Parlament › Comissions › Comissió d'Economia › 2026 › 10 - Octubre › …
 *
 * Cada carpeta i cada fitxer és un DriveNode (es veuen a /arxius). El visor de
 * la sessió reprodueix la còpia local (GET …/sessions/[id]/videos/[videoId])
 * servida amb Range: el navegador només en demana els trossos que reprodueix.
 *
 * Estats (ParlamentSessioVideo.fitxerEstat): null → PENDENT → DESCARREGANT →
 * COMPLETAT | ERROR (reintents amb espera creixent, fins a 5). Un mateix vídeo
 * del Canal (videoId) es descarrega una sola vegada encara que el tinguin
 * diversos espais parlamentaris.
 *
 * Programació: font de sincronització «videos-descarrega» (cada hora) que
 * encua els vídeos nous i engega el treballador en segon pla (cua en memòria
 * amb PARLAMENT_VIDEOS_CONCURRENCIA descàrregues simultànies i bloqueig a la BD).
 * En arrencar, es reprenen les descàrregues a mitges. Configuració: vegeu
 * configDescarrega() a lib/parlament-videos-descarrega-core.ts.
 */

import { spawn } from "child_process";
import fs from "fs/promises";
import path from "path";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { resolvePhysicalPath } from "./drive-storage";
import { ambitVideo } from "./parlament-transcripcio-ia-core";
import { parseProgresFfmpeg } from "./parlament-transcripcio-ia-core";
import { duradaHls } from "./parlament-transcripcio-ia";
import {
  argsFfmpegVideo,
  configDescarrega,
  esCandidat,
  midaText,
  ordenaCua,
  rutaVideo,
  NOM_CARPETA_ARREL,
  type AmbitVideo,
  type ConfigDescarrega,
} from "./parlament-videos-descarrega-core";
import { afegeixError, resultatBuit, type ContextSync, type FontSync, type ResultatSync, type SalutDades } from "./parlament-sync-tipus";

export const CLAU_FONT_VIDEOS_DESCARREGA = "videos-descarrega";

const BLOQUEIG_MS = 15 * 60_000;
const MIDA_MINIMA = 100 * 1024;

class ErrorDefinitiu extends Error {}

// ─── Carpetes del Drive ───────────────────────────────────────────────────────

/** rutaFisica → id de la carpeta (DriveNode) */
const carpetes = new Map<string, string>();

function esDuplicat(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/** Carpeta del Drive (Espai Comú) amb aquesta ruta física; la crea (també al disc) si cal. */
async function asseguraCarpeta(nom: string, rutaFisica: string, parentId: string | null): Promise<string> {
  const cache = carpetes.get(rutaFisica);
  if (cache) return cache;
  await fs.mkdir(resolvePhysicalPath(rutaFisica), { recursive: true });
  const busca = () => prisma.driveNode.findFirst({ where: { rutaFisica }, select: { id: true, tipus: true, eliminat: true, parentId: true } });
  let node = await busca();
  if (node && node.tipus !== "CARPETA") throw new ErrorDefinitiu(`Al Drive hi ha un fitxer on hi hauria d'anar la carpeta ${rutaFisica}`);
  if (!node) {
    try {
      node = await prisma.driveNode.create({
        data: { nom, tipus: "CARPETA", ownerId: null, esCompartit: true, parentId, rutaFisica, tags: ["parlament"] },
        select: { id: true, tipus: true, eliminat: true, parentId: true },
      });
    } catch (err) {
      // Una altra descàrrega l'ha creat alhora
      if (!esDuplicat(err)) throw err;
      node = await busca();
      if (!node) throw err;
    }
  } else if (node.eliminat) {
    // Era a la paperera: es recupera (si no, els vídeos nous no es veurien)
    await prisma.driveNode.update({ where: { id: node.id }, data: { eliminat: false, eliminatAt: null, ...(node.parentId !== parentId && parentId ? { parentId } : {}) } });
  }
  carpetes.set(rutaFisica, node.id);
  return node.id;
}

/** Crea (o recupera) la cadena de carpetes Parlament › … i en retorna la ruta física i l'id de la darrera. */
async function asseguraCadena(cfg: ConfigDescarrega, noms: string[]): Promise<{ rutaFisica: string; id: string }> {
  let ruta = cfg.dirArrel;
  let id = await asseguraCarpeta(NOM_CARPETA_ARREL, ruta, null);
  for (const nom of noms) {
    ruta = path.posix.join(ruta, nom);
    id = await asseguraCarpeta(nom, ruta, id);
  }
  return { rutaFisica: ruta, id };
}

/** DriveNode del fitxer descarregat (l'adopta si la sincronització del Drive ja l'havia importat). */
async function asseguraNodeFitxer(nom: string, rutaFisica: string, parentId: string, mida: number, ambit: AmbitVideo): Promise<string> {
  const data = {
    nom, tipus: "FITXER" as const, ownerId: null, esCompartit: true, parentId, rutaFisica,
    mimetype: "video/mp4", mida: BigInt(mida), tags: ["parlament", "vídeo", ambit === "PLE" ? "ple" : "comissió"],
    eliminat: false, eliminatAt: null,
  };
  const ex = await prisma.driveNode.findFirst({ where: { rutaFisica }, select: { id: true } });
  if (ex) {
    await prisma.driveNode.update({ where: { id: ex.id }, data });
    return ex.id;
  }
  try {
    return (await prisma.driveNode.create({ data, select: { id: true } })).id;
  } catch (err) {
    if (!esDuplicat(err)) throw err;
    const n = await prisma.driveNode.findFirst({ where: { rutaFisica }, select: { id: true } });
    if (!n) throw err;
    await prisma.driveNode.update({ where: { id: n.id }, data });
    return n.id;
  }
}

// ─── Sistema de fitxers ──────────────────────────────────────────────────────

async function existeix(rel: string | null | undefined): Promise<boolean> {
  if (!rel) return false;
  try {
    return (await fs.stat(resolvePhysicalPath(rel))).isFile();
  } catch {
    return false;
  }
}

/** Espai lliure (GB) al disc del Drive, o null si no es pot saber. */
async function espaiLliureGb(): Promise<number | null> {
  try {
    const statfs = (fs as unknown as { statfs?: (p: string) => Promise<{ bavail: number | bigint; bsize: number | bigint }> }).statfs;
    if (!statfs) return null;
    const s = await statfs(resolvePhysicalPath("."));
    return (Number(s.bavail) * Number(s.bsize)) / 1024 ** 3;
  } catch {
    return null;
  }
}

/** Còpia HLS → MP4 amb ffmpeg. `onSegons` rep els segons escrits. */
function copiaHls(url: string, sortidaAbs: string, opts: { signal?: AbortSignal; onSegons?: (s: number) => void; timeoutMs?: number }): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.FFMPEG_PATH || "ffmpeg", argsFfmpegVideo(url, sortidaAbs), { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    let buf = "";
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(kill, opts.timeoutMs ?? 8 * 3600_000);
    opts.signal?.addEventListener("abort", kill, { once: true });
    child.stdout.on("data", (d: Buffer) => {
      buf += d.toString();
      const linies = buf.split(/\r?\n/);
      buf = linies.pop() ?? "";
      for (const l of linies) {
        const s = parseProgresFfmpeg(l);
        if (s !== null) opts.onSegons?.(s);
      }
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-3000);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject((err as NodeJS.ErrnoException).code === "ENOENT" ? new ErrorDefinitiu("No s'ha trobat ffmpeg al servidor (instal·la'l o configura FFMPEG_PATH)") : err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", kill);
      if (opts.signal?.aborted) return reject(new Error("Descàrrega aturada"));
      if (code === 0) return resolve();
      reject(new Error(`ffmpeg ha fallat (codi ${code}): ${stderr.trim().split("\n").pop()?.slice(0, 300) ?? ""}`));
    });
  });
}

// ─── Descàrrega d'un vídeo ────────────────────────────────────────────────────

const SELECT_VIDEO = {
  id: true, espaiId: true, videoId: true, titol: true, data: true, signes: true, urlHls: true, duradaSeg: true,
  agrupacio: true, organNom: true, fitxerIntents: true,
  sessio: { select: { organCodi: true, organNom: true, numSessio: true } },
} satisfies Prisma.ParlamentSessioVideoSelect;

/** Marca com a descarregades totes les files (de qualsevol espai) d'aquest vídeo del Canal. */
async function marcaCompletat(videoId: string, dades: { fitxerPath: string; fitxerMida: bigint; driveNodeId: string }): Promise<void> {
  await prisma.parlamentSessioVideo.updateMany({
    where: { videoId },
    data: { ...dades, fitxerEstat: "COMPLETAT", fitxerProgres: 100, fitxerError: null, fitxerAt: new Date(), fitxerBloquejat: null },
  });
}

/** Descarrega un vídeo (fila ja reclamada amb el bloqueig). */
async function processa(id: string, cfg: ConfigDescarrega, signal: AbortSignal): Promise<void> {
  const v = await prisma.parlamentSessioVideo.findUnique({ where: { id }, select: SELECT_VIDEO });
  if (!v) return;
  try {
    // Ja descarregat per un altre espai (mateix vídeo del Canal)?
    const altre = await prisma.parlamentSessioVideo.findFirst({
      where: { videoId: v.videoId, fitxerEstat: "COMPLETAT", fitxerPath: { not: null }, driveNodeId: { not: null }, id: { not: v.id } },
      select: { fitxerPath: true, fitxerMida: true, driveNodeId: true },
    });
    if (altre?.fitxerPath && altre.driveNodeId && (await existeix(altre.fitxerPath))) {
      await marcaCompletat(v.videoId, { fitxerPath: altre.fitxerPath, fitxerMida: altre.fitxerMida ?? BigInt(0), driveNodeId: altre.driveNodeId });
      return;
    }
    if (!v.urlHls) throw new ErrorDefinitiu("El Canal no ha publicat l'HLS del vídeo");

    const ambit = ambitVideo({ organCodi: v.sessio?.organCodi ?? null, agrupacio: v.agrupacio, organNom: v.organNom });
    const { carpetes: noms, fitxer } = rutaVideo({
      videoId: v.videoId, titol: v.titol, data: v.data, ambit, signes: v.signes,
      organNom: v.sessio?.organNom ?? v.organNom, numSessio: v.sessio?.numSessio ?? null,
    });
    const carpeta = await asseguraCadena(cfg, noms);
    const rel = path.posix.join(carpeta.rutaFisica, fitxer);
    const abs = resolvePhysicalPath(rel);
    // Fitxer temporal ocult (la sincronització del Drive ignora els noms amb «.»)
    const tmp = path.join(path.dirname(abs), `.${v.videoId}.${process.pid}.part.mp4`);

    if (!(await existeix(rel))) {
      const durada = (await duradaHls(v.urlHls, signal).catch(() => null)) ?? v.duradaSeg ?? null;
      await prisma.parlamentSessioVideo.updateMany({ where: { videoId: v.videoId }, data: { fitxerEstat: "DESCARREGANT", fitxerProgres: 0, fitxerError: null } });
      let ultim = 0;
      try {
        await copiaHls(v.urlHls, tmp, {
          signal,
          onSegons: (s) => {
            const ara = Date.now();
            if (ara - ultim < 10_000) return;
            ultim = ara;
            const pct = durada ? Math.min(99, Math.round((s / durada) * 100)) : null;
            void prisma.parlamentSessioVideo
              .updateMany({ where: { videoId: v.videoId }, data: { fitxerProgres: pct, fitxerBloquejat: new Date(ara + BLOQUEIG_MS) } })
              .catch(() => null);
          },
        });
        const mida = (await fs.stat(tmp).catch(() => null))?.size ?? 0;
        if (mida < MIDA_MINIMA) throw new Error("ffmpeg no ha produït vídeo (HLS buit o inaccessible)");
        await fs.rename(tmp, abs);
      } finally {
        await fs.unlink(tmp).catch(() => null);
      }
    }
    const mida = (await fs.stat(abs)).size;
    const driveNodeId = await asseguraNodeFitxer(fitxer, rel, carpeta.id, mida, ambit);
    await marcaCompletat(v.videoId, { fitxerPath: rel, fitxerMida: BigInt(mida), driveNodeId });
    logger.info({ videoId: v.videoId, rel, mida: midaText(mida) }, "[parlament-videos] Vídeo desat al Drive");
  } catch (err) {
    const missatge = err instanceof Error ? err.message : String(err);
    const intents = err instanceof ErrorDefinitiu ? cfg.maxIntents : v.fitxerIntents + 1;
    logger.warn({ err: missatge, videoId: v.videoId }, "[parlament-videos] Error descarregant el vídeo");
    await prisma.parlamentSessioVideo.updateMany({
      where: { videoId: v.videoId, fitxerEstat: { not: "COMPLETAT" } },
      data: { fitxerEstat: "ERROR", fitxerError: missatge.slice(0, 1000), fitxerIntents: intents, fitxerProgres: null, fitxerBloquejat: null },
    });
  }
}

// ─── Treballador (cua en memòria) ─────────────────────────────────────────────

const enCurs = new Map<string, AbortController>();
let arrencat = false;
let bombant = false;
let senseEspai = false;

/** Reclama el següent vídeo PENDENT (de qualsevol espai) i en posa el bloqueig. */
async function reclamaSeguent(): Promise<string | null> {
  const ara = new Date();
  const ocupats = Array.from(enCurs.keys());
  const candidats = await prisma.parlamentSessioVideo.findMany({
    where: {
      fitxerEstat: "PENDENT",
      OR: [{ fitxerBloquejat: null }, { fitxerBloquejat: { lt: ara } }],
      ...(ocupats.length ? { videoId: { notIn: ocupats } } : {}),
    },
    orderBy: { data: "desc" },
    take: 5,
    select: { id: true, videoId: true },
  });
  for (const c of candidats) {
    // Bloqueig de totes les files del mateix vídeo (diversos espais)
    const r = await prisma.parlamentSessioVideo.updateMany({
      where: { videoId: c.videoId, OR: [{ fitxerBloquejat: null }, { fitxerBloquejat: { lt: ara } }] },
      data: { fitxerBloquejat: new Date(ara.getTime() + BLOQUEIG_MS) },
    });
    if (r.count > 0 && !enCurs.has(c.videoId)) return c.id;
  }
  return null;
}

/** Omple les places lliures de la cua. */
async function bomba(): Promise<void> {
  if (bombant) return;
  bombant = true;
  try {
    const cfg = configDescarrega();
    while (enCurs.size < cfg.concurrencia) {
      const lliure = await espaiLliureGb();
      if (lliure !== null && lliure < cfg.minLliureGb) {
        if (!senseEspai) logger.warn({ lliureGb: Math.round(lliure) }, "[parlament-videos] Poc espai lliure al disc: s'aturen les descàrregues");
        senseEspai = true;
        return;
      }
      senseEspai = false;
      const id = await reclamaSeguent();
      if (!id) return;
      const fila = await prisma.parlamentSessioVideo.findUnique({ where: { id }, select: { videoId: true } });
      if (!fila) continue;
      const ctrl = new AbortController();
      enCurs.set(fila.videoId, ctrl);
      void processa(id, cfg, ctrl.signal)
        .catch((err) => logger.warn({ err: String(err), id }, "[parlament-videos] Error inesperat"))
        .finally(() => {
          enCurs.delete(fila.videoId);
          void prisma.parlamentSessioVideo.updateMany({ where: { videoId: fila.videoId }, data: { fitxerBloquejat: null } }).catch(() => null);
          void bomba();
        });
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "[parlament-videos] Error omplint la cua de descàrregues");
  } finally {
    bombant = false;
  }
}

/** En arrencar: allibera bloquejos i torna a la cua les descàrregues a mitges. */
export function startVideosDescarregaWorker(): void {
  if (arrencat) return;
  arrencat = true;
  if (!configDescarrega().actiu) return;
  void prisma.parlamentSessioVideo
    .updateMany({ where: { fitxerEstat: "DESCARREGANT" }, data: { fitxerEstat: "PENDENT", fitxerProgres: null } })
    .then(() => prisma.parlamentSessioVideo.updateMany({ where: { fitxerBloquejat: { not: null } }, data: { fitxerBloquejat: null } }))
    .then(() => bomba())
    .catch((err) => logger.warn({ err: String(err) }, "[parlament-videos] No s'han pogut reprendre les descàrregues"));
}

/** Atura totes les descàrregues en curs (tornen a PENDENT). */
export async function aturaDescarregues(): Promise<number> {
  const n = enCurs.size;
  for (const c of Array.from(enCurs.values())) c.abort();
  return n;
}

// ─── Selecció (font de sincronització) ────────────────────────────────────────

const SELECT_FILA = {
  id: true, videoId: true, data: true, signes: true, urlHls: true, agrupacio: true, organNom: true,
  fitxerEstat: true, fitxerIntents: true, fitxerPath: true, updatedAt: true,
  sessio: { select: { organCodi: true } },
} satisfies Prisma.ParlamentSessioVideoSelect;

type FilaSel = Prisma.ParlamentSessioVideoGetPayload<{ select: typeof SELECT_FILA }>;

const ambitDe = (r: FilaSel): AmbitVideo => ambitVideo({ organCodi: r.sessio?.organCodi ?? null, agrupacio: r.agrupacio, organNom: r.organNom });

/**
 * Encua (PENDENT) tots els vídeos de l'espai que cal descarregar i engega la
 * cua. Amb `reintentaErrors`, també els que han esgotat els intents.
 */
export async function encuaVideos(espaiId: string, opts: { reintentaErrors?: boolean; ambit?: AmbitVideo | null; videoIds?: string[] } = {}): Promise<{ candidats: number; encuats: number; reenllacats: number }> {
  const cfg = configDescarrega();
  const ara = new Date();
  const rows = await prisma.parlamentSessioVideo.findMany({
    where: { espaiId, ...(opts.videoIds ? { id: { in: opts.videoIds } } : {}) },
    select: SELECT_FILA,
  });
  // Còpies ja fetes per un altre espai (mateix vídeo del Canal)
  const fetes = new Map(
    (
      await prisma.parlamentSessioVideo.findMany({
        where: { videoId: { in: rows.map((r) => r.videoId) }, espaiId: { not: espaiId }, fitxerEstat: "COMPLETAT", driveNodeId: { not: null } },
        select: { videoId: true, fitxerPath: true, fitxerMida: true, driveNodeId: true },
      })
    ).map((r) => [r.videoId, r]),
  );
  const cands: Array<Omit<FilaSel, "updatedAt"> & { ambit: AmbitVideo; updatedAt: Date | null }> = [];
  let reenllacats = 0;
  for (const r of rows) {
    const ambit = ambitDe(r);
    if (opts.ambit && ambit !== opts.ambit) continue;
    const fitxerOk = r.fitxerEstat === "COMPLETAT" ? await existeix(r.fitxerPath) : true;
    const fila = { ...r, ambit, fitxerIntents: opts.reintentaErrors && r.fitxerEstat === "ERROR" ? 0 : r.fitxerIntents, updatedAt: opts.reintentaErrors ? null : r.updatedAt };
    if (!esCandidat(fila, cfg, ara, fitxerOk)) continue;
    const f = fetes.get(r.videoId);
    if (f?.fitxerPath && f.driveNodeId && (await existeix(f.fitxerPath))) {
      await prisma.parlamentSessioVideo.update({
        where: { id: r.id },
        data: { fitxerPath: f.fitxerPath, fitxerMida: f.fitxerMida, driveNodeId: f.driveNodeId, fitxerEstat: "COMPLETAT", fitxerProgres: 100, fitxerError: null, fitxerAt: new Date() },
      });
      reenllacats++;
      continue;
    }
    cands.push(fila);
  }
  let encuats = 0;
  for (const c of ordenaCua(cands)) {
    const u = await prisma.parlamentSessioVideo.updateMany({
      where: { id: c.id, OR: [{ fitxerEstat: null }, { fitxerEstat: { in: ["ERROR", "COMPLETAT", "OMES"] } }] },
      data: { fitxerEstat: "PENDENT", fitxerProgres: null, ...(opts.reintentaErrors ? { fitxerIntents: 0 } : {}) },
    });
    encuats += u.count;
  }
  if (cfg.actiu || opts.videoIds) void bomba();
  return { candidats: cands.length, encuats, reenllacats };
}

/** Resum de l'estat de les còpies locals d'un espai. */
export async function resumDescarregues(espaiId: string) {
  const [grups, mida] = await Promise.all([
    prisma.parlamentSessioVideo.groupBy({ by: ["fitxerEstat"], where: { espaiId, signes: false }, _count: { _all: true } }),
    prisma.parlamentSessioVideo.aggregate({ where: { espaiId, fitxerEstat: "COMPLETAT" }, _sum: { fitxerMida: true } }),
  ]);
  const n = (e: string | null) => grups.find((g) => g.fitxerEstat === e)?._count._all ?? 0;
  const total = grups.reduce((s, g) => s + g._count._all, 0);
  return {
    total,
    completats: n("COMPLETAT"),
    pendents: n("PENDENT"),
    descarregant: n("DESCARREGANT"),
    errors: n("ERROR"),
    sense: n(null) + n("OMES"),
    bytes: Number(mida._sum.fitxerMida ?? 0),
    enCurs: enCurs.size,
    senseEspai,
  };
}

async function executa(ctx: ContextSync): Promise<ResultatSync> {
  const r = resultatBuit();
  const cfg = configDescarrega();
  if (!cfg.actiu) {
    ctx.log("Descàrrega automàtica desactivada (PARLAMENT_VIDEOS_DESCARREGA=0)");
    return r;
  }
  try {
    await fs.mkdir(resolvePhysicalPath(cfg.dirArrel), { recursive: true });
  } catch (e) {
    afegeixError(r, `No es pot escriure a ${cfg.dirArrel}: ${(e as Error).message}`);
    return r;
  }
  startVideosDescarregaWorker();
  const x = await encuaVideos(ctx.espaiId);
  const resum = await resumDescarregues(ctx.espaiId);
  r.creats = x.encuats;
  r.actualitzats = x.reenllacats;
  r.pendents = resum.pendents + resum.descarregant;
  r.detalls = { ...x, ...resum, mida: midaText(resum.bytes), dir: cfg.dirArrel };
  ctx.log(`${x.candidats} vídeos per descarregar; ${x.encuats} encuats; ${resum.completats} ja desats al Drive (${midaText(resum.bytes)})`);
  if (resum.senseEspai) afegeixError(r, `Poc espai lliure al disc (mínim ${cfg.minLliureGb} GB, PARLAMENT_VIDEOS_MIN_LLIURE_GB): descàrregues aturades`);
  return r;
}

async function salut(espaiId: string): Promise<SalutDades> {
  const cfg = configDescarrega();
  const s = await resumDescarregues(espaiId);
  const c = (clau: string, etiqueta: string, n: number, total: number) => ({ clau, etiqueta, n, total, percent: total ? Math.round((n / total) * 1000) / 10 : null });
  const avisos: string[] = [];
  if (!cfg.actiu) avisos.push("Descàrrega automàtica desactivada (PARLAMENT_VIDEOS_DESCARREGA=0)");
  if (s.senseEspai) avisos.push(`Poc espai lliure al disc: descàrregues aturades (mínim ${cfg.minLliureGb} GB)`);
  if (s.errors) avisos.push(`${s.errors} vídeos amb error de descàrrega`);
  return {
    historic: false,
    historicComplet: null,
    pendents: s.pendents + s.descarregant + s.sense,
    cursors: [],
    cobertura: [
      c("videosDesats", "Vídeos desats al Drive", s.completats, s.total),
      c("videosDescarregant", "Vídeos descarregant-se", s.descarregant, s.total),
      c("videosPendents", "Vídeos a la cua", s.pendents, s.total),
      c("videosErrors", "Vídeos amb error", s.errors, s.total),
      c("videosGb", "GB desats", Math.round(s.bytes / 1024 ** 3), Math.round(s.bytes / 1024 ** 3)),
    ],
    avisos,
  };
}

export const FONT_VIDEOS_DESCARREGA: FontSync = {
  clau: CLAU_FONT_VIDEOS_DESCARREGA,
  titol: "Vídeos al Drive",
  descripcio:
    "Descarrega els vídeos del Ple i de les comissions del Canal Parlament (MP4, sense recodificar) a l'Espai Comú del Drive: Parlament › Plens › any › mes i Parlament › Comissions › comissió › any › mes. El visor de les sessions els reprodueix des de Clio, carregant-los a trossos.",
  cadencia: "HORARIA",
  tempsMaxim: 5 * 60_000,
  executa,
  salut,
};

// ─── Lectura per al visor i la ruta del fitxer ────────────────────────────────

export interface FitxerLocal {
  fitxerPath: string;
  driveNodeId: string | null;
}

/** Còpies locals existents d'uns vídeos (id de ParlamentSessioVideo → fitxer). */
export async function fitxersLocals(videos: Array<{ id: string; fitxerEstat: string | null; fitxerPath: string | null; driveNodeId: string | null }>): Promise<Map<string, FitxerLocal>> {
  const out = new Map<string, FitxerLocal>();
  await Promise.all(
    videos.map(async (v) => {
      if (v.fitxerEstat === "COMPLETAT" && v.fitxerPath && (await existeix(v.fitxerPath))) out.set(v.id, { fitxerPath: v.fitxerPath, driveNodeId: v.driveNodeId });
    }),
  );
  return out;
}
