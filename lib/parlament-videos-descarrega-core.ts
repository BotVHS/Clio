/**
 * Còpia local dels vídeos del Canal Parlament al Drive — part pura (sense BD ni
 * sistema de fitxers): rutes de carpetes, noms de fitxer, arguments d'ffmpeg,
 * configuració i selecció de candidats. La part de servidor és a
 * lib/parlament-videos-descarrega.ts.
 *
 * Estructura (relativa a DRIVE_ROOT_PATH, per defecte «drive/parlament»):
 *   Parlament/Plens/<any>/<MM - Mes>/<AAAA-MM-DD - títol [id].mp4>
 *   Parlament/Comissions/<comissió>/<any>/<MM - Mes>/<AAAA-MM-DD - títol [id].mp4>
 */

export type AmbitVideo = "PLE" | "COMISSIONS";

export const ESTATS_FITXER = ["PENDENT", "DESCARREGANT", "COMPLETAT", "ERROR", "OMES"] as const;
export type EstatFitxer = (typeof ESTATS_FITXER)[number];

export const MESOS_CA = ["Gener", "Febrer", "Març", "Abril", "Maig", "Juny", "Juliol", "Agost", "Setembre", "Octubre", "Novembre", "Desembre"] as const;

export const CARPETA_PLENS = "Plens";
export const CARPETA_COMISSIONS = "Comissions";
export const NOM_CARPETA_ARREL = "Parlament";

// ─── Configuració ─────────────────────────────────────────────────────────────

export interface ConfigDescarrega {
  /** PARLAMENT_VIDEOS_DESCARREGA=0 desactiva la descàrrega automàtica */
  actiu: boolean;
  /** Descàrregues simultànies (PARLAMENT_VIDEOS_CONCURRENCIA, 1-6, per defecte 2) */
  concurrencia: number;
  /** Carpeta arrel relativa a DRIVE_ROOT_PATH (PARLAMENT_VIDEOS_DIR, per defecte drive/parlament) */
  dirArrel: string;
  /** Àmbits que es descarreguen (PARLAMENT_VIDEOS_AMBITS, per defecte PLE,COMISSIONS) */
  ambits: AmbitVideo[];
  /** També les còpies en llengua de signes (PARLAMENT_VIDEOS_SIGNES=1) */
  signes: boolean;
  /** Espai lliure mínim al disc per començar una descàrrega (PARLAMENT_VIDEOS_MIN_LLIURE_GB, per defecte 20) */
  minLliureGb: number;
  /** Intents abans de deixar-lo en ERROR definitiu */
  maxIntents: number;
}

function enter(v: string | undefined, def: number, min: number, max: number): number {
  const n = parseInt(v ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}

/** Carpeta relativa segura (sense «..», barres inicials ni finals). */
export function normalitzaDirArrel(v: string | undefined): string {
  const parts = (v ?? "").split(/[\\/]+/).map((p) => p.trim()).filter((p) => p && p !== "." && p !== "..");
  return parts.length ? parts.join("/") : "drive/parlament";
}

export function configDescarrega(env: Record<string, string | undefined> = process.env): ConfigDescarrega {
  const ambits = (env.PARLAMENT_VIDEOS_AMBITS ?? "PLE,COMISSIONS")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s): s is AmbitVideo => s === "PLE" || s === "COMISSIONS");
  return {
    actiu: env.PARLAMENT_VIDEOS_DESCARREGA !== "0",
    concurrencia: enter(env.PARLAMENT_VIDEOS_CONCURRENCIA, 2, 1, 6),
    dirArrel: normalitzaDirArrel(env.PARLAMENT_VIDEOS_DIR),
    ambits: ambits.length ? Array.from(new Set(ambits)) : ["PLE", "COMISSIONS"],
    signes: env.PARLAMENT_VIDEOS_SIGNES === "1",
    minLliureGb: enter(env.PARLAMENT_VIDEOS_MIN_LLIURE_GB, 20, 0, 100_000),
    maxIntents: 5,
  };
}

// ─── Rutes i noms ─────────────────────────────────────────────────────────────

/** Data local de Barcelona (AAAA-MM-DD). */
export function dataLocal(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Nom vàlid per a una carpeta o un fitxer del Drive i del disc. */
export function nomSegur(nom: string, max = 120): string {
  const net = nom
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s*:\s*/g, " - ")
    .replace(/[/\\*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .replace(/[-. ]+$/, "");
  if (!net) return "Sense nom";
  if (net.length <= max) return net;
  return net.slice(0, max).replace(/[\s.-]+$/, "");
}

/** «Comissió d'Economia» tal com la desa l'òrgan; treu prefixos del títol del Canal si cal. */
export function nomComissio(organNom: string | null | undefined, titol?: string | null): string {
  const base = organNom?.trim() || titol?.split(/[.·|]/)[0]?.trim() || "Altres òrgans";
  return nomSegur(base, 100);
}

export interface VideoPerRuta {
  videoId: string;
  titol: string;
  data: Date;
  ambit: AmbitVideo;
  organNom?: string | null;
  numSessio?: string | null;
  signes?: boolean;
}

/** Carpetes (de l'arrel «Parlament» cap avall) i nom del fitxer d'un vídeo. */
export function rutaVideo(v: VideoPerRuta): { carpetes: string[]; fitxer: string } {
  const dia = dataLocal(v.data);
  const [any, mes] = dia.split("-");
  const carpetaMes = `${mes} - ${MESOS_CA[parseInt(mes, 10) - 1] ?? mes}`;
  const carpetes = v.ambit === "PLE" ? [CARPETA_PLENS, any, carpetaMes] : [CARPETA_COMISSIONS, nomComissio(v.organNom, v.titol), any, carpetaMes];
  const sessio = v.numSessio && !new RegExp(`sessi[oó]\\s*(n[uú]m\\.?\\s*)?${v.numSessio}\\b`, "i").test(v.titol) ? `Sessió ${v.numSessio} - ` : "";
  const signes = v.signes && !/signes/i.test(v.titol) ? " (llengua de signes)" : "";
  const fitxer = `${dia} - ${nomSegur(`${sessio}${v.titol}${signes}`, 150)} [${nomSegur(v.videoId, 30)}].mp4`;
  return { carpetes, fitxer };
}

// ─── ffmpeg ───────────────────────────────────────────────────────────────────

/**
 * HLS del Canal → MP4 sense recodificar (còpia dels fluxos). `+faststart` posa
 * l'índex (moov) al principi: el navegador pot començar a reproduir i saltar a
 * qualsevol minut demanant només els trossos (Range) que necessita.
 */
export function argsFfmpegVideo(url: string, sortida: string): string[] {
  return [
    "-hide_banner", "-nostdin", "-nostats", "-loglevel", "error", "-y",
    "-rw_timeout", "30000000", "-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "30",
    "-i", url,
    // La millor variant de vídeo i d'àudio (selecció per defecte d'ffmpeg); sense subtítols ni dades
    "-sn", "-dn",
    "-c", "copy",
    "-bsf:a", "aac_adtstoasc",
    "-movflags", "+faststart",
    "-f", "mp4",
    "-progress", "pipe:1",
    sortida,
  ];
}

// ─── Selecció ─────────────────────────────────────────────────────────────────

export interface FilaVideo {
  id: string;
  videoId: string;
  data: Date;
  signes: boolean;
  urlHls: string | null;
  ambit: AmbitVideo;
  fitxerEstat: string | null;
  fitxerIntents: number;
  updatedAt?: Date | null;
}

/** Espera abans de reintentar un vídeo amb error: 1 h, 2 h, 4 h, 8 h... */
export function esperaReintentMs(intents: number): number {
  return Math.min(48, 2 ** Math.max(0, intents - 1)) * 3600_000;
}

/**
 * Cert si cal (re)descarregar el vídeo: té HLS, és d'un àmbit configurat, no és
 * d'avui (el directe pot ser obert) i no està ja descarregat, en curs o
 * esgotat. `fitxerExisteix` diu si la còpia COMPLETADA encara és al disc.
 */
export function esCandidat(v: FilaVideo, cfg: Pick<ConfigDescarrega, "ambits" | "signes" | "maxIntents">, ara: Date, fitxerExisteix = true): boolean {
  if (!v.urlHls) return false;
  if (v.signes && !cfg.signes) return false;
  if (!cfg.ambits.includes(v.ambit)) return false;
  if (dataLocal(v.data) >= dataLocal(ara)) return false;
  switch (v.fitxerEstat) {
    case null:
    case undefined:
    case "OMES":
      return true;
    case "COMPLETAT":
      return !fitxerExisteix;
    case "ERROR":
      if (v.fitxerIntents >= cfg.maxIntents) return false;
      return !v.updatedAt || ara.getTime() - v.updatedAt.getTime() >= esperaReintentMs(v.fitxerIntents);
    default:
      // PENDENT o DESCARREGANT: ja és a la cua
      return false;
  }
}

/** Ordre de descàrrega: del més nou al més antic; a igual dia, el Ple primer. */
export function ordenaCua<T extends { data: Date; ambit: AmbitVideo }>(vs: T[]): T[] {
  return [...vs].sort((a, b) => {
    const da = dataLocal(a.data);
    const db = dataLocal(b.data);
    if (da !== db) return da < db ? 1 : -1;
    if (a.ambit !== b.ambit) return a.ambit === "PLE" ? -1 : 1;
    return b.data.getTime() - a.data.getTime();
  });
}

/** «1,2 GB» */
export function midaText(bytes: number | bigint | null | undefined): string {
  const n = Number(bytes ?? 0);
  if (!n) return "0 B";
  const u = ["B", "kB", "MB", "GB", "TB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toLocaleString("ca", { maximumFractionDigits: i >= 3 ? 1 : 0 })} ${u[i]}`;
}
