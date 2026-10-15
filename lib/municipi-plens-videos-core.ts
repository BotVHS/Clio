/**
 * Còpia local (MP4) dels vídeos dels plens municipals al Drive — part pura
 * (sense BD ni sistema de fitxers): configuració, rutes, arguments de yt-dlp i
 * selecció de candidats. La part de servidor és a lib/municipi-plens-videos.ts.
 *
 * Estructura (relativa a DRIVE_ROOT_PATH, per defecte «drive/municipis»):
 *   <espaiId>/<any>/<MM - Mes>/<AAAA-MM-DD - títol [id].mp4>
 * Al Drive: Plens municipals › <Nom del municipi> › <any> › <MM - Mes> › …
 *
 * A diferència dels vídeos del Parlament (Espai Comú), aquestes carpetes són
 * PRIVADES: només hi tenen accés els administradors del Drive i els membres del
 * municipi amb el permís «plens» (comparticions de lectura gestionades per
 * Clio, vegeu sincronitzaAccesVideos).
 */

import { dataLocal, esperaReintentMs, MESOS_CA, nomSegur } from "./parlament-videos-descarrega-core";

export const NOM_CARPETA_ARREL_PLENS = "Plens municipals";
export const ESTATS_VIDEO_PLE = ["PENDENT", "DESCARREGANT", "COMPLETAT", "ERROR"] as const;
export type EstatVideoPle = (typeof ESTATS_VIDEO_PLE)[number];

// ─── Configuració ─────────────────────────────────────────────────────────────

export interface ConfigVideosPlens {
  /** PLENS_VIDEOS_DESCARREGA=0 desactiva la còpia automàtica */
  actiu: boolean;
  /** Descàrregues simultànies (PLENS_VIDEOS_CONCURRENCIA, 1-4, per defecte 1) */
  concurrencia: number;
  /** Carpeta arrel relativa a DRIVE_ROOT_PATH (PLENS_VIDEOS_DIR, per defecte drive/municipis) */
  dirArrel: string;
  /** Alçada màxima dels vídeos de YouTube (PLENS_VIDEOS_ALCADA, per defecte 720) */
  alcadaMax: number;
  /** Espai lliure mínim al disc per començar una descàrrega (PLENS_VIDEOS_MIN_LLIURE_GB, per defecte 20) */
  minLliureGb: number;
  /** Intents abans de deixar-lo en ERROR definitiu */
  maxIntents: number;
}

function enter(v: string | undefined, def: number, min: number, max: number): number {
  const n = parseInt(v ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}

/** Carpeta relativa segura (sense «..», barres inicials ni finals). */
export function normalitzaDirPlens(v: string | undefined): string {
  const parts = (v ?? "").split(/[\\/]+/).map((p) => p.trim()).filter((p) => p && p !== "." && p !== "..");
  return parts.length ? parts.join("/") : "drive/municipis";
}

export function configVideosPlens(env: Record<string, string | undefined> = process.env): ConfigVideosPlens {
  return {
    actiu: env.PLENS_VIDEOS_DESCARREGA !== "0",
    concurrencia: enter(env.PLENS_VIDEOS_CONCURRENCIA, 1, 1, 4),
    dirArrel: normalitzaDirPlens(env.PLENS_VIDEOS_DIR),
    alcadaMax: enter(env.PLENS_VIDEOS_ALCADA, 720, 144, 2160),
    minLliureGb: enter(env.PLENS_VIDEOS_MIN_LLIURE_GB, 20, 0, 100_000),
    maxIntents: 5,
  };
}

// ─── Rutes i noms ─────────────────────────────────────────────────────────────

/**
 * Segment de ruta física d'un municipi: l'id de l'espai (no canvia si es
 * reanomena o se'n canvia el slug; el nom visible al Drive és el del municipi).
 */
export function carpetaFisicaMunicipi(espaiId: string): string {
  return nomSegur(espaiId.replace(/[^A-Za-z0-9_-]+/g, "-"), 80) || "municipi";
}

export interface PlePerRuta {
  id: string;
  youtubeId: string;
  titol: string | null;
  dataPle: Date | null;
  periodeAny: number | null;
  periodeMes: number | null;
  createdAt: Date;
}

/** Dia (AAAA-MM-DD) al qual es classifica el ple: celebració, si no període, si no alta. */
export function diaPle(p: Pick<PlePerRuta, "dataPle" | "periodeAny" | "periodeMes" | "createdAt">): string {
  if (p.dataPle) return dataLocal(p.dataPle);
  if (p.periodeAny && p.periodeMes) return `${p.periodeAny}-${String(p.periodeMes).padStart(2, "0")}-01`;
  return dataLocal(p.createdAt);
}

/** Carpetes (sota la del municipi) i nom del fitxer d'un ple. */
export function rutaVideoPle(p: PlePerRuta): { carpetes: string[]; fitxer: string } {
  const dia = diaPle(p);
  const [any, mes] = dia.split("-");
  const carpetaMes = `${mes} - ${MESOS_CA[parseInt(mes, 10) - 1] ?? mes}`;
  const titol = p.titol?.trim() || "Ple municipal";
  const fitxer = `${dia} - ${nomSegur(titol, 150)} [${nomSegur(p.youtubeId, 30)}].mp4`;
  return { carpetes: [any, carpetaMes], fitxer };
}

// ─── yt-dlp ───────────────────────────────────────────────────────────────────

/**
 * Arguments (després dels base) per descarregar un vídeo de YouTube en MP4
 * (H.264/AAC si n'hi ha, fins a `alcada` píxels) amb l'índex al principi
 * (`+faststart`): el visor el pot reproduir a trossos (Range).
 * L'URL va sempre després de `--` (mai no es pot llegir com una opció).
 */
export function argsYtdlpVideoPle(url: string, sortidaPlantilla: string, alcada: number): string[] {
  const h = Math.round(alcada);
  return [
    "--newline",
    "--progress-template",
    "download:[plens] %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s",
    "-f",
    `bv*[height<=${h}][ext=mp4]+ba[ext=m4a]/b[height<=${h}][ext=mp4]/bv*[height<=${h}]+ba/b[height<=${h}]/b`,
    "--merge-output-format", "mp4",
    "--remux-video", "mp4",
    "--postprocessor-args", "ffmpeg:-movflags +faststart",
    "-o", sortidaPlantilla,
    "--",
    url,
  ];
}

// ─── Selecció ─────────────────────────────────────────────────────────────────

export interface FilaVideoPle {
  estat: string;
  videoEstat: string | null;
  videoIntents: number;
  /** Darrera modificació (per a l'espera entre reintents) */
  updatedAt?: Date | null;
}

/**
 * Cert si cal (re)descarregar el vídeo del ple: no està cancel·lat, i no està
 * ja descarregat, en curs o amb els intents esgotats. `fitxerExisteix` diu si
 * la còpia COMPLETADA encara és al disc.
 */
export function esCandidatVideoPle(v: FilaVideoPle, cfg: Pick<ConfigVideosPlens, "maxIntents">, ara: Date, fitxerExisteix = true): boolean {
  if (v.estat === "CANCELLAT") return false;
  switch (v.videoEstat) {
    case null:
    case undefined:
      return true;
    case "COMPLETAT":
      return !fitxerExisteix;
    case "ERROR":
      if (v.videoIntents >= cfg.maxIntents) return false;
      return !v.updatedAt || ara.getTime() - v.updatedAt.getTime() >= esperaReintentMs(v.videoIntents);
    default:
      // PENDENT o DESCARREGANT: ja és a la cua
      return false;
  }
}

/**
 * Comparticions del Drive que cal crear i esborrar perquè la carpeta del
 * municipi la vegin exactament els usuaris de `usuaris` (membres amb el permís
 * «plens»). `actuals`: userId → id de la compartició USER existent.
 */
export function diffComparticions(usuaris: Iterable<string>, actuals: ReadonlyMap<string, string>): { crear: string[]; esborrar: string[] } {
  const volguts = new Set(usuaris);
  const crear = Array.from(volguts).filter((u) => !actuals.has(u));
  const esborrar: string[] = [];
  actuals.forEach((shareId, userId) => {
    if (!volguts.has(userId)) esborrar.push(shareId);
  });
  return { crear, esborrar };
}
