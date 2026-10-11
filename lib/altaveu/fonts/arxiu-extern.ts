/**
 * Altaveu v3 (P5, E5) — RECURSOS D'ARXIU de Pexels i Pixabay (API gratuïtes
 * amb clau: PEXELS_API_KEY, PIXABAY_API_KEY). NOMÉS servidor.
 *
 *   - `cercaArxiuExtern`: cerca de vídeos o fotos (resultats amb autoria);
 *   - `fontArxiuExtern` (FontRecursos, origen ARXIU_EXTERN): en importar, el
 *     servidor torna a demanar l'element per id a l'API (no es confia en cap
 *     URL del client), en tria el fitxer (≤ 1080p) i desa la llicència i
 *     l'autoria a `origenMeta` (atribució). La preparació el descarrega com
 *     qualsevol altre recurs.
 * Sense clau, la font no és disponible i la UI amaga la pestanya.
 */

import fs from "fs/promises";
import path from "path";
import type { Prisma, VideoRecurs } from "@prisma/client";
import { prisma } from "../../prisma";
import { resolvePhysicalPath } from "../../drive-storage";
import { potImportar, type ContextAltaveu } from "../acces";
import type { ArxiuExternResultat } from "../api-v3";
import { ErrorFont, dirRecurs, hashOrigen, nomNet } from "./comu";
import type { EntradaPreparacio, FontRecursos } from "./index";

export type FontArxiu = "pexels" | "pixabay";

export interface InputArxiuExtern {
  tipus: "ARXIU_EXTERN";
  font: FontArxiu;
  idExtern: string;
  tipusRecurs: "VIDEO" | "IMATGE";
  espaiId?: string | null;
  nom?: string;
}

export const LLICENCIES_ARXIU: Record<FontArxiu, { nom: string; url: string }> = {
  pexels: { nom: "Llicència de Pexels", url: "https://www.pexels.com/license/" },
  pixabay: { nom: "Llicència de contingut de Pixabay", url: "https://pixabay.com/service/license-summary/" },
};

/** Hosts d'on es pot descarregar (els fitxers que retornen les API) */
const HOSTS_PERMESOS = [/(^|\.)pexels\.com$/i, /(^|\.)pixabay\.com$/i, /(^|\.)vimeocdn\.com$/i];

export function urlPermesa(u: string): boolean {
  try {
    const x = new URL(u);
    return x.protocol === "https:" && HOSTS_PERMESOS.some((re) => re.test(x.hostname));
  } catch {
    return false;
  }
}

export function clauArxiu(font: FontArxiu): string | null {
  const k = font === "pexels" ? process.env.PEXELS_API_KEY : process.env.PIXABAY_API_KEY;
  return k && k.trim() ? k.trim() : null;
}

export function fontsArxiuDisponibles(): FontArxiu[] {
  return (["pexels", "pixabay"] as const).filter((f) => !!clauArxiu(f));
}

// ─── Respostes de les API (només els camps que es fan servir) ──────────────────

interface PexelsVideo {
  id: number;
  width: number;
  height: number;
  duration: number;
  url: string;
  image: string;
  user: { name: string; url: string };
  video_files: Array<{ quality: string | null; file_type: string; width: number | null; height: number | null; link: string }>;
}
interface PexelsFoto {
  id: number;
  width: number;
  height: number;
  url: string;
  photographer: string;
  photographer_url: string;
  src: { original: string; large2x: string; large: string; medium: string; tiny: string };
  alt?: string;
}
interface PixabayImatge {
  id: number;
  pageURL: string;
  previewURL: string;
  webformatURL: string;
  largeImageURL: string;
  imageWidth: number;
  imageHeight: number;
  user: string;
  user_id: number;
  tags?: string;
}
interface PixabayVideo {
  id: number;
  pageURL: string;
  duration: number;
  user: string;
  user_id: number;
  tags?: string;
  videos: Partial<Record<"large" | "medium" | "small" | "tiny", { url: string; width: number; height: number; thumbnail?: string }>>;
}

/** Fitxer de vídeo ≤ 1080 px al costat curt, el més gran (Pexels) */
export function triaFitxerPexels(v: PexelsVideo): { url: string; w: number; h: number } | null {
  const mp4 = v.video_files.filter((f) => f.file_type === "video/mp4" && f.width && f.height && urlPermesa(f.link));
  const ok = mp4.filter((f) => Math.min(f.width!, f.height!) <= 1080).sort((a, b) => b.width! * b.height! - a.width! * a.height!);
  const f = ok[0] ?? mp4.sort((a, b) => a.width! * a.height! - b.width! * b.height!)[0];
  return f ? { url: f.link, w: f.width!, h: f.height! } : null;
}

export function triaFitxerPixabay(v: PixabayVideo): { url: string; w: number; h: number } | null {
  const ordre = ["large", "medium", "small", "tiny"] as const;
  for (const k of ordre) {
    const f = v.videos[k];
    if (f?.url && urlPermesa(f.url) && f.width && f.height && Math.min(f.width, f.height) <= 1080) return { url: f.url, w: f.width, h: f.height };
  }
  const f = ordre.map((k) => v.videos[k]).find((x) => x?.url && urlPermesa(x.url));
  return f ? { url: f.url, w: f.width, h: f.height } : null;
}

async function demana<T>(url: string, capcaleres: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const r = await fetch(url, { headers: { Accept: "application/json", ...capcaleres }, signal: signal ?? AbortSignal.timeout(15_000), cache: "no-store" });
  if (r.status === 429) throw new ErrorFont("S'ha superat el límit de peticions de l'arxiu: torna-ho a provar d'aquí a una estona", 429, "RATE_LIMIT");
  if (!r.ok) throw new ErrorFont("L'arxiu extern no respon", 502, "ARXIU_EXTERN");
  return (await r.json()) as T;
}

export function resultatPexelsVideo(v: PexelsVideo): ArxiuExternResultat {
  return { font: "pexels", idExtern: String(v.id), tipus: "VIDEO", miniatura: v.image, amplada: v.width, alcada: v.height, durada: v.duration ?? null, autor: v.user?.name ?? "Pexels", urlAutor: v.user?.url ?? null, urlPagina: v.url };
}
export function resultatPexelsFoto(f: PexelsFoto): ArxiuExternResultat {
  return { font: "pexels", idExtern: String(f.id), tipus: "IMATGE", miniatura: f.src.medium || f.src.tiny, amplada: f.width, alcada: f.height, durada: null, autor: f.photographer || "Pexels", urlAutor: f.photographer_url || null, urlPagina: f.url };
}
export function resultatPixabayImatge(i: PixabayImatge): ArxiuExternResultat {
  return { font: "pixabay", idExtern: String(i.id), tipus: "IMATGE", miniatura: i.webformatURL || i.previewURL, amplada: i.imageWidth, alcada: i.imageHeight, durada: null, autor: i.user || "Pixabay", urlAutor: i.user ? `https://pixabay.com/users/${encodeURIComponent(i.user)}-${i.user_id}/` : null, urlPagina: i.pageURL };
}
export function resultatPixabayVideo(v: PixabayVideo): ArxiuExternResultat {
  const gran = v.videos.large ?? v.videos.medium ?? v.videos.small ?? v.videos.tiny;
  return {
    font: "pixabay",
    idExtern: String(v.id),
    tipus: "VIDEO",
    miniatura: v.videos.medium?.thumbnail ?? v.videos.small?.thumbnail ?? v.videos.tiny?.thumbnail ?? "",
    amplada: gran?.width ?? 0,
    alcada: gran?.height ?? 0,
    durada: v.duration ?? null,
    autor: v.user || "Pixabay",
    urlAutor: v.user ? `https://pixabay.com/users/${encodeURIComponent(v.user)}-${v.user_id}/` : null,
    urlPagina: v.pageURL,
  };
}

/** Cerca a l'arxiu extern (una pàgina) */
export async function cercaArxiuExtern(font: FontArxiu, q: string, tipus: "VIDEO" | "IMATGE", pagina = 1): Promise<{ resultats: ArxiuExternResultat[]; seguent: string | null }> {
  const clau = clauArxiu(font);
  if (!clau) throw new ErrorFont("Aquest arxiu no està configurat", 404, "NO_DISPONIBLE");
  const query = encodeURIComponent(q.trim().slice(0, 100));
  const pp = 24;
  const p = Math.max(1, Math.min(50, Math.floor(pagina)));
  if (font === "pexels") {
    if (tipus === "VIDEO") {
      const r = await demana<{ videos: PexelsVideo[]; next_page?: string }>(`https://api.pexels.com/videos/search?query=${query}&per_page=${pp}&page=${p}`, { Authorization: clau });
      return { resultats: (r.videos ?? []).map(resultatPexelsVideo).filter((x) => urlPermesa(x.miniatura)), seguent: r.next_page ? String(p + 1) : null };
    }
    const r = await demana<{ photos: PexelsFoto[]; next_page?: string }>(`https://api.pexels.com/v1/search?query=${query}&per_page=${pp}&page=${p}`, { Authorization: clau });
    return { resultats: (r.photos ?? []).map(resultatPexelsFoto).filter((x) => urlPermesa(x.miniatura)), seguent: r.next_page ? String(p + 1) : null };
  }
  const base = tipus === "VIDEO" ? "https://pixabay.com/api/videos/" : "https://pixabay.com/api/";
  const r = await demana<{ totalHits: number; hits: Array<PixabayImatge & PixabayVideo> }>(`${base}?key=${encodeURIComponent(clau)}&q=${query}&per_page=${pp}&page=${p}&safesearch=true&lang=ca`, {});
  const resultats = (r.hits ?? []).map((h) => (tipus === "VIDEO" ? resultatPixabayVideo(h) : resultatPixabayImatge(h))).filter((x) => !x.miniatura || urlPermesa(x.miniatura));
  return { resultats, seguent: (r.totalHits ?? 0) > p * pp ? String(p + 1) : null };
}

/** Detall d'un element (per id) amb el fitxer a descarregar */
export async function detallArxiuExtern(font: FontArxiu, idExtern: string, tipus: "VIDEO" | "IMATGE"): Promise<{ resultat: ArxiuExternResultat; fitxer: string }> {
  const clau = clauArxiu(font);
  if (!clau) throw new ErrorFont("Aquest arxiu no està configurat", 404, "NO_DISPONIBLE");
  if (!/^\d{1,15}$/.test(idExtern)) throw new ErrorFont("Element no trobat", 404, "NOT_FOUND");
  if (font === "pexels") {
    if (tipus === "VIDEO") {
      const v = await demana<PexelsVideo>(`https://api.pexels.com/videos/videos/${idExtern}`, { Authorization: clau });
      const f = triaFitxerPexels(v);
      if (!f) throw new ErrorFont("Aquest vídeo no té cap fitxer descarregable", 422, "SENSE_FITXER");
      return { resultat: resultatPexelsVideo(v), fitxer: f.url };
    }
    const f = await demana<PexelsFoto>(`https://api.pexels.com/v1/photos/${idExtern}`, { Authorization: clau });
    const url = f.src.large2x || f.src.original;
    if (!urlPermesa(url)) throw new ErrorFont("Aquesta foto no té cap fitxer descarregable", 422, "SENSE_FITXER");
    return { resultat: resultatPexelsFoto(f), fitxer: url };
  }
  const base = tipus === "VIDEO" ? "https://pixabay.com/api/videos/" : "https://pixabay.com/api/";
  const r = await demana<{ hits: Array<PixabayImatge & PixabayVideo> }>(`${base}?key=${encodeURIComponent(clau)}&id=${idExtern}`, {});
  const h = r.hits?.[0];
  if (!h) throw new ErrorFont("Element no trobat", 404, "NOT_FOUND");
  if (tipus === "VIDEO") {
    const f = triaFitxerPixabay(h);
    if (!f) throw new ErrorFont("Aquest vídeo no té cap fitxer descarregable", 422, "SENSE_FITXER");
    return { resultat: resultatPixabayVideo(h), fitxer: f.url };
  }
  const url = h.largeImageURL || h.webformatURL;
  if (!urlPermesa(url)) throw new ErrorFont("Aquesta imatge no té cap fitxer descarregable", 422, "SENSE_FITXER");
  return { resultat: resultatPixabayImatge(h), fitxer: url };
}

/** Text d'atribució («Foto de X a Pexels») */
export function atribucioArxiu(r: Pick<ArxiuExternResultat, "font" | "tipus" | "autor">): string {
  return `${r.tipus === "VIDEO" ? "Vídeo" : "Foto"} de ${r.autor} a ${r.font === "pexels" ? "Pexels" : "Pixabay"}`;
}

interface MetaArxiu {
  font: FontArxiu;
  idExtern: string;
  autor: string;
  urlAutor: string | null;
  urlPagina: string;
  urlDescarrega: string;
  llicencia: string;
  urlLlicencia: string;
  atribucio: string;
}

const MAX_IMATGE = 40 * 1024 * 1024;

export const fontArxiuExtern: FontRecursos<InputArxiuExtern> = {
  origen: "ARXIU_EXTERN",

  async resol(ctx: ContextAltaveu, input) {
    const espaiId = input.espaiId ?? null;
    if (input.font !== "pexels" && input.font !== "pixabay") throw new ErrorFont("Arxiu desconegut", 400, "VALIDATION_ERROR");
    if (!potImportar(ctx, "ARXIU_EXTERN", espaiId)) throw new ErrorFont("No tens permís per importar a Altaveu", 403, "FORBIDDEN");
    const { resultat, fitxer } = await detallArxiuExtern(input.font, input.idExtern, input.tipusRecurs);
    const hash = hashOrigen("ARXIU_EXTERN", `${input.font}:${input.tipusRecurs}:${input.idExtern}`);
    const existent = await prisma.videoRecurs.findFirst({
      where: { origenTipus: "ARXIU_EXTERN", hashOrigen: hash, propietariId: ctx.userId, espaiMunicipalId: espaiId, estat: { notIn: ["ERROR", "CANCELLAT", "ARXIVAT"] } },
      select: { id: true },
    });
    if (existent) return { reutilitza: existent.id };
    const llic = LLICENCIES_ARXIU[input.font];
    const meta: MetaArxiu = {
      font: input.font,
      idExtern: input.idExtern,
      autor: resultat.autor,
      urlAutor: resultat.urlAutor,
      urlPagina: resultat.urlPagina,
      urlDescarrega: fitxer,
      llicencia: llic.nom,
      urlLlicencia: llic.url,
      atribucio: atribucioArxiu(resultat),
    };
    const crear: Prisma.VideoRecursCreateInput = {
      tipus: input.tipusRecurs,
      nom: nomNet(input.nom || meta.atribucio),
      propietari: { connect: { id: ctx.userId } },
      ...(espaiId ? { espaiMunicipal: { connect: { id: espaiId } } } : {}),
      visibilitat: espaiId ? "ESPAI" : "PRIVAT",
      origenTipus: "ARXIU_EXTERN",
      origenRef: `${input.font}:${input.idExtern}`,
      hashOrigen: hash,
      origenMeta: meta as unknown as Prisma.InputJsonValue,
      etiquetes: ["arxiu", input.font],
      estat: "PENDENT",
      fase: "A la cua",
    };
    return { crear };
  },

  async entrada(recurs: VideoRecurs, signal: AbortSignal): Promise<EntradaPreparacio> {
    const m = (recurs.origenMeta ?? {}) as Partial<MetaArxiu>;
    if (!m.urlDescarrega || !urlPermesa(m.urlDescarrega)) throw new Error("L'enllaç de l'arxiu extern no és vàlid");
    if (recurs.tipus !== "IMATGE") return { tipus: "url", url: m.urlDescarrega };
    // Les imatges es preparen des d'un fitxer: es descarrega (amb límit de mida)
    const r = await fetch(m.urlDescarrega, { signal, redirect: "follow" });
    if (!r.ok || !r.body) throw new Error("No s'ha pogut descarregar la imatge de l'arxiu");
    if (!urlPermesa(r.url || m.urlDescarrega)) throw new Error("L'arxiu ha redirigit a un lloc no permès");
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > MAX_IMATGE) throw new Error("La imatge de l'arxiu és massa gran");
    const tmp = resolvePhysicalPath(path.posix.join(dirRecurs(recurs.id), "tmp", `arxiu-${Date.now()}`));
    await fs.mkdir(path.dirname(tmp), { recursive: true });
    await fs.writeFile(tmp, buf);
    return { tipus: "fitxer", path: tmp, temporal: true };
  },
};
