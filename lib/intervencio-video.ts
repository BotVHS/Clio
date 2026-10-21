/**
 * Fragment del vídeo del ple (o de la comissió) d'una intervenció
 * d'«Activitat parlamentària». NOMÉS servidor; part pura i contracte a
 * lib/intervencio-video-core.ts.
 *
 * La intervenció (polític + dia + ple/comissió) es busca als vídeos del Canal
 * Parlament que els espais parlamentaris ja tenen sincronitzats: primer a les
 * intervencions del Canal (ràpid, indexat) i, si el vídeo no en té de la
 * persona, a la transcripció amb IA (visor del ple). Quan el vídeo és al Drive
 * (lib/parlament-videos-descarrega.ts) i l'usuari té accés a l'espai, es
 * reprodueix la còpia local (MP4 amb Range: es pot saltar al minut sense
 * baixar la resta); si no, l'HLS públic del Canal.
 */

import type { Session } from "next-auth";
import type { TipusSessio } from "@prisma/client";
import { prisma } from "./prisma";
import { getOrSetCache } from "./cache";
import { logger } from "./logger";
import { canEnterParlament, currentParlamentUser, getParlamentAccess, potSobreOrgan, type ParlamentAccess } from "./parlament-espai-access";
import { CANAL_AGRUPACIO_COMISSIONS, CANAL_AGRUPACIO_PLENS, dataLocalIso, urlCanalVideo } from "./parlament-sessions-core";
import { carregaPleVisor } from "./parlament-ple-visor-server";
import {
  agrupaClips, diesIntervencio, mateixaComissio, mateixaPersona,
  type ClipVideoIntervencio, type FragmentVideoIntervencio, type TramVideo,
} from "./intervencio-video-core";

const CACHE_TTL_SECONDS = 600;
const MAX_CLIPS = 6;
const ORGAN_PLE = "46";

export interface IntervencioPerVideo {
  id: string;
  updatedAt: Date;
  data: Date;
  politic: string;
  tipusSessio: TipusSessio | null;
  comissio: { nom: string } | null;
}

/** Còpia del vídeo en un espai (el mateix vídeo del Canal pot ser a diversos espais). */
interface Copia {
  rowId: string;
  slug: string;
  sessioId: string | null;
  organCodi: string;
  local: boolean;
}

/** Clip independent de l'usuari (es desa a la cache). */
interface Candidat {
  id: string;
  iniciSeg: number;
  fiSeg: number;
  hora: string | null;
  tipusCanal: string[];
  titolVideo: string;
  dia: string;
  urlCanal: string;
  urlHls: string | null;
  /** Temps relatius al vídeo sencer: es pot fer servir la còpia local */
  videoSencer: boolean;
  font: "CANAL" | "IA";
  copies: Copia[];
}

async function calculaCandidats(i: IntervencioPerVideo): Promise<Candidat[]> {
  const dies = diesIntervencio(i.data, dataLocalIso);
  const espais = await prisma.espaiParlamentari.findMany({ where: { actiu: true }, select: { id: true, slug: true } });
  if (!espais.length) return [];
  const slugPerEspai = new Map(espais.map((e) => [e.id, e.slug]));

  const dia0 = new Date(`${dies.slice().sort()[0]}T00:00:00Z`);
  const rows = await prisma.parlamentSessioVideo.findMany({
    where: {
      espaiId: { in: espais.map((e) => e.id) },
      signes: false,
      data: { gte: new Date(dia0.getTime() - 86_400_000), lt: new Date(dia0.getTime() + 3 * 86_400_000) },
    },
    select: {
      id: true, espaiId: true, sessioId: true, videoId: true, agrupacio: true, titol: true, organNom: true, data: true, urlHls: true,
      fitxerEstat: true, fitxerPath: true,
      sessio: { select: { organCodi: true, organNom: true } },
      transcripcioIa: { select: { estat: true } },
    },
    orderBy: { data: "asc" },
  });

  const organDe = (r: (typeof rows)[number]) => r.sessio?.organCodi ?? (r.agrupacio === CANAL_AGRUPACIO_PLENS ? ORGAN_PLE : "");
  let videos = rows.filter((r) => dies.includes(dataLocalIso(r.data)));
  if (i.tipusSessio === "PLE") videos = videos.filter((r) => organDe(r) === ORGAN_PLE || r.agrupacio === CANAL_AGRUPACIO_PLENS);
  if (i.tipusSessio === "COMISSIO") {
    videos = videos.filter((r) => r.agrupacio === CANAL_AGRUPACIO_COMISSIONS || (organDe(r) && organDe(r) !== ORGAN_PLE));
    const nom = i.comissio?.nom;
    const mateixa = nom ? videos.filter((r) => mateixaComissio(nom, r.sessio?.organNom ?? r.organNom)) : [];
    if (mateixa.length) videos = mateixa;
  }
  if (!videos.length) return [];

  // Un sol registre per vídeo del Canal (el primer), amb les còpies de cada espai
  const perVideo = new Map<string, { principal: (typeof videos)[number]; copies: Copia[] }>();
  for (const r of videos) {
    const g = perVideo.get(r.videoId) ?? { principal: r, copies: [] };
    g.copies.push({ rowId: r.id, slug: slugPerEspai.get(r.espaiId) ?? "", sessioId: r.sessioId, organCodi: organDe(r), local: r.fitxerEstat === "COMPLETAT" && !!r.fitxerPath });
    perVideo.set(r.videoId, g);
  }
  const grups = Array.from(perVideo.values());

  const espaisVideos = Array.from(new Set(videos.map((v) => v.espaiId)));
  const [diputats, estrats] = await Promise.all([
    prisma.parlamentDiputat.findMany({ where: { espaiId: { in: espaisVideos } }, select: { codi: true, nomComplet: true } }),
    prisma.parlamentIntervencioVideo.findMany({
      where: { videoId: { in: grups.map((g) => g.principal.id) } },
      select: { videoId: true, offsetSeg: true, fiSeg: true, duradaSeg: true, inici: true, tipus: true, orador: true, diputatCodi: true, urlHls: true },
      orderBy: { ordre: "asc" },
    }),
  ]);
  const codis = new Set(diputats.filter((d) => mateixaPersona(i.politic, d.nomComplet)).map((d) => d.codi));
  const coincideix = (nom: string | null | undefined, codi: string | null | undefined) => (!!codi && codis.has(codi)) || (!!nom && mateixaPersona(i.politic, nom));

  const out: Candidat[] = [];
  const base = (g: (typeof grups)[number]) => ({
    titolVideo: g.principal.titol,
    dia: dataLocalIso(g.principal.data),
    urlCanal: urlCanalVideo(g.principal.videoId, g.principal.agrupacio),
    copies: g.copies,
  });

  for (const g of grups) {
    const v = g.principal;
    // ── Intervencions del Canal ──
    const propis = estrats.filter((e) => e.videoId === v.id);
    const trams: TramVideo[] = propis.map((e) => ({
      fontClau: e.urlHls ?? v.urlHls ?? "",
      iniciSeg: e.offsetSeg,
      fiSeg: e.fiSeg ?? e.offsetSeg + (e.duradaSeg ?? 0),
      hora: e.inici,
      tipus: e.tipus,
      coincideix: coincideix(e.orador, e.diputatCodi),
    }));
    const clips = agrupaClips(trams);
    for (const c of clips) {
      if (!c.fontClau) continue;
      out.push({
        id: `c${v.videoId}-${c.iniciSeg}`, iniciSeg: c.iniciSeg, fiSeg: c.fiSeg, hora: c.hora, tipusCanal: c.tipusCanal,
        urlHls: c.fontClau, videoSencer: c.fontClau === v.urlHls, font: "CANAL", ...base(g),
      });
    }
    if (clips.length || v.transcripcioIa?.estat !== "COMPLETAT") continue;

    // ── Transcripció amb IA (el Canal no ha partit aquest vídeo per oradors) ──
    const copia = g.copies.find((c) => c.sessioId);
    const espaiId = videos.find((r) => r.id === copia?.rowId)?.espaiId;
    if (!copia?.sessioId || !espaiId) continue;
    try {
      const espai = await prisma.espaiParlamentari.findUnique({ where: { id: espaiId } });
      const visor = espai ? await carregaPleVisor(espai, copia.sessioId) : null;
      if (!visor) continue;
      const oradors = new Map(visor.oradors.map((o) => [o.clau, o]));
      const fonts = new Map(visor.fonts.filter((f) => f.videoId === v.videoId).map((f) => [f.id, f]));
      const tramsIa: TramVideo[] = visor.segments
        .filter((s) => fonts.has(s.fontId) && s.font && s.font !== "CANAL")
        .map((s) => {
          const o = oradors.get(s.orador);
          return { fontClau: s.fontId, iniciSeg: s.iniciSeg, fiSeg: s.fiSeg, hora: s.inici, tipus: s.tipus, coincideix: coincideix(o?.nom, o?.diputatCodi) };
        });
      for (const c of agrupaClips(tramsIa)) {
        const f = fonts.get(c.fontClau);
        const hls = f ? (f.local ? f.urlHls ?? null : f.url) : null;
        out.push({
          id: `w${v.videoId}-${c.iniciSeg}`, iniciSeg: c.iniciSeg, fiSeg: c.fiSeg, hora: c.hora, tipusCanal: c.tipusCanal,
          urlHls: hls, videoSencer: true, font: "IA", ...base(g),
        });
      }
    } catch (err) {
      logger.warn({ err, intervencioId: i.id, videoId: v.videoId }, "[intervencio-video] Transcripció amb IA no disponible");
    }
  }
  return out.sort((a, b) => a.dia.localeCompare(b.dia) || a.iniciSeg - b.iniciSeg).slice(0, MAX_CLIPS);
}

/**
 * Clips del vídeo de la intervenció per a l'usuari de la sessió: còpia local i
 * enllaç al visor només als espais on pot veure les sessions d'aquell òrgan.
 */
export async function fragmentVideoIntervencio(i: IntervencioPerVideo, session: Session): Promise<FragmentVideoIntervencio> {
  const candidats = await getOrSetCache(`intervencio-video:${i.id}:${i.updatedAt.getTime()}`, CACHE_TTL_SECONDS, () => calculaCandidats(i));
  if (!candidats.length) return { clips: [] };

  const user = await currentParlamentUser(session);
  const accessos = new Map<string, Promise<ParlamentAccess | null>>();
  const accesPer = (slug: string) => {
    if (!accessos.has(slug)) accessos.set(slug, getParlamentAccess(user, slug).catch(() => null));
    return accessos.get(slug)!;
  };
  const pot = async (c: Copia) => {
    if (!c.slug || !c.sessioId) return false;
    const a = await accesPer(c.slug);
    return !!a && canEnterParlament(a) && potSobreOrgan(a, [c.organCodi === ORGAN_PLE ? "plens.veure" : "comissions.veure"], [c.organCodi]);
  };

  const clips = await Promise.all(
    candidats.map(async (c): Promise<ClipVideoIntervencio | null> => {
      const permeses: Copia[] = [];
      for (const copia of c.copies) if (await pot(copia)) permeses.push(copia);
      const visor = permeses[0];
      const local = c.videoSencer ? permeses.find((p) => p.local) : undefined;
      const url = local
        ? `/api/parlament/espais/${encodeURIComponent(local.slug)}/sessions/${encodeURIComponent(local.sessioId!)}/videos/${encodeURIComponent(local.rowId)}`
        : c.urlHls;
      if (!url) return null;
      return {
        id: c.id,
        tipus: local ? "mp4" : "hls",
        url,
        urlHls: local ? c.urlHls : null,
        iniciSeg: c.iniciSeg,
        fiSeg: c.fiSeg,
        hora: c.hora,
        tipusCanal: c.tipusCanal,
        titolVideo: c.titolVideo,
        dia: c.dia,
        urlCanal: c.urlCanal,
        visorUrl: visor
          ? visor.organCodi === ORGAN_PLE
            ? `/parlament/${visor.slug}/plens/${visor.sessioId}`
            : `/parlament/${visor.slug}/comissions/${encodeURIComponent(visor.organCodi)}/${visor.sessioId}`
          : null,
        font: c.font,
      };
    }),
  );
  return { clips: clips.filter((c): c is ClipVideoIntervencio => c !== null) };
}
