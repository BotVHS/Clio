/**
 * Còpia local (MP4) dels vídeos dels plens municipals al Drive. NOMÉS servidor.
 *
 * Com amb els vídeos del Parlament (lib/parlament-videos-descarrega.ts), cada
 * ple es descarrega un cop (YouTube amb yt-dlp; enllaç directe amb ffmpeg,
 * sense recodificar i amb `+faststart`) i es desa al Drive:
 *
 *   Plens municipals › <Nom del municipi> › 2026 › 07 - Juliol › 2026-07-21 - … [id].mp4
 *
 * ACCÉS: a diferència del Parlament (Espai Comú, per a tothom), aquestes
 * carpetes són privades (ownerId null, esCompartit false). Només hi accedeixen:
 *   - els administradors del Drive (rol ADMIN/MASTER), i
 *   - els membres del municipi amb el permís «plens» (com a mínim VIEW), amb una
 *     compartició de LECTURA sobre la carpeta del municipi que Clio manté
 *     sincronitzada (sincronitzaAccesVideos): s'afegeix en donar d'alta un
 *     membre o canviar-li el rol i es treu quan en surt o perd el permís. Les
 *     comparticions d'usuari d'aquestes carpetes les gestiona Clio (les manuals
 *     es treuen), no s'hi permeten enllaços públics i les de grup (que només
 *     pot fer un admin) es respecten.
 * El visor del ple reprodueix la còpia per GET /api/municipi/[slug]/plens/[id]/video,
 * que comprova l'accés al municipi (no el del Drive).
 *
 * Estats (MunicipiPle.videoEstat): null → PENDENT → DESCARREGANT → COMPLETAT |
 * ERROR (reintents amb espera creixent, fins a 5). Treballador en segon pla
 * (cua en memòria, PLENS_VIDEOS_CONCURRENCIA, bloqueig a la BD); cada hora
 * s'encuen els plens nous i es revisa l'accés. Configuració: configVideosPlens()
 * a lib/municipi-plens-videos-core.ts.
 */

import fs from "fs/promises";
import path from "path";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { resolvePhysicalPath } from "./drive-storage";
import { argsFfmpegVideo, midaText } from "./parlament-videos-descarrega-core";
import { comprovaUrlDirecta, duradaMitja, runFfmpeg, runYtdlp, ytdlpBaseArgs } from "./municipi-plens-pipeline";
import { esPleYoutube } from "./municipi-plens";
import { rolPermisos } from "./municipi-db";
import { municipiLevelAtLeast } from "./municipi-permissions";
import {
  argsYtdlpVideoPle,
  carpetaFisicaMunicipi,
  configVideosPlens,
  diffComparticions,
  esCandidatVideoPle,
  rutaVideoPle,
  NOM_CARPETA_ARREL_PLENS,
  type ConfigVideosPlens,
} from "./municipi-plens-videos-core";

const BLOQUEIG_MS = 15 * 60_000;
const MIDA_MINIMA = 100 * 1024;
const TAG = "plens";

class ErrorDefinitiu extends Error {}

function esDuplicat(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

// ─── Carpetes del Drive (privades) ────────────────────────────────────────────

/** rutaFisica → id de la carpeta */
const carpetes = new Map<string, string>();

/**
 * Carpeta privada del Drive amb aquesta ruta física; la crea (també al disc) si
 * cal. Si existia però era a l'Espai Comú o tenia propietari (p. ex. importada
 * per la sincronització del disc), la torna privada.
 */
async function asseguraCarpeta(nom: string, rutaFisica: string, parentId: string | null): Promise<string> {
  const cache = carpetes.get(rutaFisica);
  if (cache) return cache;
  await fs.mkdir(resolvePhysicalPath(rutaFisica), { recursive: true });
  const busca = () =>
    prisma.driveNode.findFirst({ where: { rutaFisica }, select: { id: true, tipus: true, eliminat: true, parentId: true, esCompartit: true, ownerId: true, nom: true } });
  let node = await busca();
  if (node && node.tipus !== "CARPETA") throw new ErrorDefinitiu(`Al Drive hi ha un fitxer on hi hauria d'anar la carpeta ${rutaFisica}`);
  if (!node) {
    try {
      node = await prisma.driveNode.create({
        data: { nom, tipus: "CARPETA", ownerId: null, esCompartit: false, parentId, rutaFisica, tags: [TAG] },
        select: { id: true, tipus: true, eliminat: true, parentId: true, esCompartit: true, ownerId: true, nom: true },
      });
    } catch (err) {
      if (!esDuplicat(err)) throw err;
      node = await busca();
      if (!node) throw err;
    }
  }
  if (node.eliminat || node.esCompartit || node.ownerId !== null || node.parentId !== parentId || node.nom !== nom) {
    await prisma.driveNode.update({
      where: { id: node.id },
      data: { eliminat: false, eliminatAt: null, esCompartit: false, ownerId: null, parentId, nom },
    });
  }
  carpetes.set(rutaFisica, node.id);
  return node.id;
}

/** Carpeta del municipi (Plens municipals › municipi): on van les comparticions. */
async function asseguraCarpetaMunicipi(cfg: ConfigVideosPlens, espaiId: string, nom: string): Promise<{ rutaFisica: string; id: string }> {
  const arrel = await asseguraCarpeta(NOM_CARPETA_ARREL_PLENS, cfg.dirArrel, null);
  const rutaFisica = path.posix.join(cfg.dirArrel, carpetaFisicaMunicipi(espaiId));
  return { rutaFisica, id: await asseguraCarpeta(nom.slice(0, 200) || "Municipi", rutaFisica, arrel) };
}

async function asseguraNodeFitxer(nom: string, rutaFisica: string, parentId: string, mida: number): Promise<string> {
  const data = {
    nom, tipus: "FITXER" as const, ownerId: null, esCompartit: false, parentId, rutaFisica,
    mimetype: "video/mp4", mida: BigInt(mida), tags: [TAG, "vídeo", "ple municipal"],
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

// ─── Control d'accés ──────────────────────────────────────────────────────────

/**
 * Deixa les comparticions de LECTURA de la carpeta del municipi exactament per
 * als membres amb el permís «plens» (cap si l'espai està desactivat). Si la
 * carpeta encara no existeix, no fa res. Retorna els canvis fets.
 */
export async function sincronitzaAccesVideos(espaiId: string): Promise<{ afegits: number; trets: number }> {
  const cfg = configVideosPlens();
  const rutaFisica = path.posix.join(cfg.dirArrel, carpetaFisicaMunicipi(espaiId));
  const carpeta = await prisma.driveNode.findFirst({ where: { rutaFisica, tipus: "CARPETA" }, select: { id: true } });
  if (!carpeta) return { afegits: 0, trets: 0 };
  // Espai esborrat o desactivat: ningú (excepte els admins del Drive)
  const espai = await prisma.espaiMunicipal.findUnique({ where: { id: espaiId }, select: { actiu: true } });

  const membres = espai?.actiu
    ? await prisma.municipiMembre.findMany({ where: { espaiId }, select: { userId: true, rol: { select: { sistema: true, permisos: true } } } })
    : [];
  const usuaris = membres.filter((m) => municipiLevelAtLeast(rolPermisos(m.rol).plens, "VIEW")).map((m) => m.userId);

  const shares = await prisma.driveShare.findMany({ where: { nodeId: carpeta.id, tipus: "USER" }, select: { id: true, userId: true, permis: true, expiresAt: true } });
  const actuals = new Map<string, string>();
  const sobrants: string[] = [];
  for (const s of shares) {
    // Només una compartició per usuari, de lectura i sense caducitat; la resta es refà
    if (!s.userId || actuals.has(s.userId) || s.permis !== "LECTURA" || s.expiresAt) sobrants.push(s.id);
    else actuals.set(s.userId, s.id);
  }
  const { crear, esborrar } = diffComparticions(usuaris, actuals);
  const treure = [...sobrants, ...esborrar];
  if (treure.length) await prisma.driveShare.deleteMany({ where: { id: { in: treure } } });
  if (crear.length) {
    await prisma.driveShare.createMany({ data: crear.map((userId) => ({ nodeId: carpeta.id, tipus: "USER" as const, userId, permis: "LECTURA" as const })) });
  }
  // Cap enllaç públic sobre els vídeos, ni comparticions d'usuari fetes a mà a les subcarpetes o als fitxers
  const fills = await prisma.driveNode.findMany({ where: { rutaFisica: { startsWith: `${rutaFisica}/` } }, select: { id: true } });
  const fillsIds = fills.map((f) => f.id);
  await prisma.driveShare.deleteMany({
    where: { OR: [{ nodeId: { in: [carpeta.id, ...fillsIds] }, tipus: "PUBLIC" }, ...(fillsIds.length ? [{ nodeId: { in: fillsIds }, tipus: "USER" as const }] : [])] },
  });

  const afegits = crear.length;
  const trets = esborrar.length;
  if (afegits || trets) logger.info({ espaiId, afegits, trets }, "[plens-videos] Accés als vídeos del Drive actualitzat");
  return { afegits, trets };
}

/** Versió «dispara i oblida» per a les rutes de membres i rols. */
export function sincronitzaAccesVideosEnSegonPla(espaiId: string): void {
  void sincronitzaAccesVideos(espaiId).catch((err) => logger.warn({ err: String(err), espaiId }, "[plens-videos] No s'ha pogut sincronitzar l'accés"));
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

// ─── Descàrrega d'un ple ──────────────────────────────────────────────────────

const SELECT_PLE = {
  id: true, espaiId: true, font: true, youtubeUrl: true, youtubeId: true, titol: true, dataPle: true,
  periodeAny: true, periodeMes: true, createdAt: true, duradaSegons: true, videoIntents: true,
  espai: { select: { nom: true } },
} satisfies Prisma.MunicipiPleSelect;

type PleSel = Prisma.MunicipiPleGetPayload<{ select: typeof SELECT_PLE }>;

async function progres(id: string, pct: number | null): Promise<void> {
  await prisma.municipiPle
    .updateMany({ where: { id }, data: { videoProgres: pct, videoBloquejat: new Date(Date.now() + BLOQUEIG_MS) } })
    .catch(() => null);
}

/** Descarrega el vídeo a `tmpBase`.mp4 (fitxer ocult: la sincronització del Drive l'ignora). */
async function descarregaA(p: PleSel, tmpBase: string, cfg: ConfigVideosPlens, signal: AbortSignal): Promise<string> {
  let ultim = 0;
  const onPct = (pct: number) => {
    const ara = Date.now();
    if (ara - ultim < 10_000) return;
    ultim = ara;
    void progres(p.id, Math.min(99, Math.max(0, Math.round(pct))));
  };
  const sortida = `${tmpBase}.mp4`;
  if (esPleYoutube(p)) {
    await runYtdlp([...ytdlpBaseArgs().filter((a) => a !== "--no-progress"), ...argsYtdlpVideoPle(p.youtubeUrl, `${tmpBase}.%(ext)s`, cfg.alcadaMax)], signal, (line) => {
      const m = line.match(/^\[plens\] (\S+) (\S+) (\S+)/);
      if (!m) return;
      const done = Number(m[1]);
      const total = Number(m[2]) || Number(m[3]);
      if (Number.isFinite(done) && total) onPct((done / total) * 100);
    }, 8 * 3600_000);
  } else {
    const url = await comprovaUrlDirecta(p.youtubeUrl);
    const durada = p.duradaSegons || (await duradaMitja(url, signal));
    await runFfmpeg(argsFfmpegVideo(url, sortida), signal, (s) => {
      if (durada) onPct((s / durada) * 100);
    }, 8 * 3600_000);
  }
  return sortida;
}

async function processa(id: string, cfg: ConfigVideosPlens, signal: AbortSignal): Promise<void> {
  const p = await prisma.municipiPle.findUnique({ where: { id }, select: SELECT_PLE });
  if (!p) return;
  let tmpBase = path.join(resolvePhysicalPath(cfg.dirArrel), `.ple-${p.id}.${process.pid}.part`);
  try {
    if (!p.youtubeUrl) throw new ErrorDefinitiu("El ple no té enllaç de vídeo");
    const municipi = await asseguraCarpetaMunicipi(cfg, p.espaiId, p.espai.nom);
    const { carpetes: noms, fitxer } = rutaVideoPle(p);
    let ruta = municipi.rutaFisica;
    let parentId = municipi.id;
    for (const nom of noms) {
      ruta = path.posix.join(ruta, nom);
      parentId = await asseguraCarpeta(nom, ruta, parentId);
    }
    const rel = path.posix.join(ruta, fitxer);
    const abs = resolvePhysicalPath(rel);
    tmpBase = path.join(path.dirname(abs), `.ple-${p.id}.${process.pid}.part`);

    if (!(await existeix(rel))) {
      await prisma.municipiPle.updateMany({ where: { id }, data: { videoEstat: "DESCARREGANT", videoProgres: 0, videoError: null } });
      try {
        const sortida = await descarregaA(p, tmpBase, cfg, signal);
        const mida = (await fs.stat(sortida).catch(() => null))?.size ?? 0;
        if (mida < MIDA_MINIMA) throw new Error("No s'ha obtingut cap vídeo (enllaç buit o inaccessible)");
        await fs.rename(sortida, abs);
      } finally {
        await netejaTemporals(tmpBase);
      }
    }
    const mida = (await fs.stat(abs)).size;
    const driveNodeId = await asseguraNodeFitxer(fitxer, rel, parentId, mida);
    await prisma.municipiPle.updateMany({
      where: { id },
      data: { videoPath: rel, videoMida: BigInt(mida), driveNodeId, videoEstat: "COMPLETAT", videoProgres: 100, videoError: null, videoAt: new Date(), videoBloquejat: null },
    });
    await sincronitzaAccesVideos(p.espaiId);
    logger.info({ pleId: id, rel, mida: midaText(mida) }, "[plens-videos] Vídeo desat al Drive");
  } catch (err) {
    if (signal.aborted) {
      await prisma.municipiPle.updateMany({ where: { id, videoEstat: "DESCARREGANT" }, data: { videoEstat: null, videoProgres: null } }).catch(() => null);
      return;
    }
    const missatge = err instanceof Error ? err.message : String(err);
    const intents = err instanceof ErrorDefinitiu ? cfg.maxIntents : p.videoIntents + 1;
    logger.warn({ err: missatge, pleId: id }, "[plens-videos] Error descarregant el vídeo");
    await prisma.municipiPle.updateMany({
      where: { id, videoEstat: { not: "COMPLETAT" } },
      data: { videoEstat: "ERROR", videoError: missatge.slice(0, 1000), videoIntents: intents, videoProgres: null, videoBloquejat: null },
    });
  }
}

/** Esborra els temporals d'una descàrrega (yt-dlp en pot deixar diversos: .f137.mp4, .part...). */
async function netejaTemporals(tmpBase: string): Promise<void> {
  const dir = path.dirname(tmpBase);
  const base = path.basename(tmpBase);
  const noms = await fs.readdir(dir).catch(() => [] as string[]);
  await Promise.all(noms.filter((n) => n.startsWith(base)).map((n) => fs.unlink(path.join(dir, n)).catch(() => null)));
}

// ─── Treballador (cua en memòria) ─────────────────────────────────────────────

const enCurs = new Map<string, AbortController>();
let arrencat = false;
let bombant = false;
let senseEspai = false;

async function reclamaSeguent(): Promise<string | null> {
  const ara = new Date();
  const ocupats = Array.from(enCurs.keys());
  const candidats = await prisma.municipiPle.findMany({
    where: {
      videoEstat: "PENDENT",
      OR: [{ videoBloquejat: null }, { videoBloquejat: { lt: ara } }],
      ...(ocupats.length ? { id: { notIn: ocupats } } : {}),
    },
    orderBy: [{ dataPle: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: 5,
    select: { id: true },
  });
  for (const c of candidats) {
    const r = await prisma.municipiPle.updateMany({
      where: { id: c.id, videoEstat: "PENDENT", OR: [{ videoBloquejat: null }, { videoBloquejat: { lt: ara } }] },
      data: { videoBloquejat: new Date(ara.getTime() + BLOQUEIG_MS) },
    });
    if (r.count > 0 && !enCurs.has(c.id)) return c.id;
  }
  return null;
}

async function bomba(): Promise<void> {
  if (bombant) return;
  bombant = true;
  try {
    const cfg = configVideosPlens();
    while (enCurs.size < cfg.concurrencia) {
      const lliure = await espaiLliureGb();
      if (lliure !== null && lliure < cfg.minLliureGb) {
        if (!senseEspai) logger.warn({ lliureGb: Math.round(lliure) }, "[plens-videos] Poc espai lliure al disc: s'aturen les descàrregues");
        senseEspai = true;
        return;
      }
      senseEspai = false;
      const id = await reclamaSeguent();
      if (!id) return;
      const ctrl = new AbortController();
      enCurs.set(id, ctrl);
      void processa(id, cfg, ctrl.signal)
        .catch((err) => logger.warn({ err: String(err), id }, "[plens-videos] Error inesperat"))
        .finally(() => {
          enCurs.delete(id);
          void prisma.municipiPle.updateMany({ where: { id }, data: { videoBloquejat: null } }).catch(() => null);
          void bomba();
        });
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "[plens-videos] Error omplint la cua de descàrregues");
  } finally {
    bombant = false;
  }
}

/** En arrencar: torna a la cua les descàrregues a mitges i encua els plens nous. */
export function startVideosPlensWorker(): void {
  if (arrencat) return;
  arrencat = true;
  if (!configVideosPlens().actiu) return;
  void prisma.municipiPle
    .updateMany({ where: { videoEstat: "DESCARREGANT" }, data: { videoEstat: "PENDENT", videoProgres: null } })
    .then(() => prisma.municipiPle.updateMany({ where: { videoBloquejat: { not: null } }, data: { videoBloquejat: null } }))
    .then(() => encuaVideosPlens())
    .catch((err) => logger.warn({ err: String(err) }, "[plens-videos] No s'han pogut reprendre les descàrregues"));
}

/**
 * Encua (PENDENT) els vídeos que cal descarregar i engega la cua. Sense opcions:
 * tots els plens de tots els municipis (cron horari). `pleIds`: només aquests
 * (p. ex. en crear-los, o el botó «Torna a descarregar», amb `reintenta`).
 */
export async function encuaVideosPlens(opts: { espaiId?: string; pleIds?: string[]; reintenta?: boolean } = {}): Promise<number> {
  const cfg = configVideosPlens();
  if (!cfg.actiu && !opts.pleIds) return 0;
  const ara = new Date();
  const rows = await prisma.municipiPle.findMany({
    where: {
      ...(opts.espaiId ? { espaiId: opts.espaiId } : {}),
      ...(opts.pleIds ? { id: { in: opts.pleIds } } : {}),
      estat: { not: "CANCELLAT" },
      OR: [{ videoEstat: null }, { videoEstat: { in: ["ERROR", "COMPLETAT"] } }],
    },
    select: { id: true, estat: true, videoEstat: true, videoIntents: true, videoPath: true, updatedAt: true },
  });
  let encuats = 0;
  for (const r of rows) {
    const fitxerOk = r.videoEstat === "COMPLETAT" ? await existeix(r.videoPath) : true;
    const fila = opts.reintenta ? { ...r, videoIntents: 0, updatedAt: null } : r;
    if (!esCandidatVideoPle(fila, cfg, ara, fitxerOk)) continue;
    const u = await prisma.municipiPle.updateMany({
      where: { id: r.id, OR: [{ videoEstat: null }, { videoEstat: { in: ["ERROR", "COMPLETAT"] } }] },
      data: { videoEstat: "PENDENT", videoProgres: null, videoError: null, ...(opts.reintenta ? { videoIntents: 0 } : {}) },
    });
    encuats += u.count;
  }
  if (encuats) void bomba();
  return encuats;
}

/** Cron horari: encua els vídeos nous i revisa l'accés de tots els municipis amb vídeos. */
export async function tascaHorariaVideosPlens(): Promise<{ encuats: number }> {
  const encuats = await encuaVideosPlens();
  // Totes les carpetes de municipi (també les d'espais esborrats o desactivats)
  const cfg = configVideosPlens();
  const arrel = await prisma.driveNode.findFirst({ where: { rutaFisica: cfg.dirArrel, tipus: "CARPETA" }, select: { id: true } });
  const carpetesMunicipi = arrel ? await prisma.driveNode.findMany({ where: { parentId: arrel.id, tipus: "CARPETA" }, select: { rutaFisica: true } }) : [];
  for (const c of carpetesMunicipi) {
    const espaiId = c.rutaFisica?.split("/").pop();
    if (!espaiId) continue;
    await sincronitzaAccesVideos(espaiId).catch((err) => logger.warn({ err: String(err), espaiId }, "[plens-videos] Error sincronitzant l'accés"));
  }
  return { encuats };
}

/**
 * En esborrar un ple: atura'n la descàrrega i envia el fitxer del Drive a la
 * paperera (es purga als 30 dies; un admin del Drive el pot recuperar).
 */
export async function retiraVideoPle(p: { id: string; driveNodeId: string | null }): Promise<void> {
  enCurs.get(p.id)?.abort();
  if (p.driveNodeId) {
    await prisma.driveNode.updateMany({ where: { id: p.driveNodeId, eliminat: false }, data: { eliminat: true, eliminatAt: new Date() } }).catch(() => null);
  }
}
