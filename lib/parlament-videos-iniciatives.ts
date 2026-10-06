/**
 * Vídeos del Canal Parlament per iniciativa. NOMÉS servidor.
 *
 * Font «videos-iniciatives» (diària): per a cada iniciativa amb possible debat
 * (no les preguntes per escrit, sol·licituds d'informació, tràmits interns…)
 * cerca al Canal Parlament (APEX 700 pàg. 4, `P4_NUM_EXPEDIENT`) els vídeos on
 * es tracta i en desa l'enllaç (ParlamentIniciativaVideo). Primer les pròpies i
 * seguides, després la resta progressivament (pressupost de cerques per
 * execució). Si el vídeo ja és a ParlamentSessioVideo (font «canal» de
 * sessions) se n'aprofiten l'HLS i els punts de l'ordre del dia (rang de temps
 * de la iniciativa); si no, per a les pròpies i seguides es llegeix la pàgina
 * del vídeo (HLS, àudio i reproductor de Watchity).
 *
 * Totes les peticions passen per siapFetch (pool concurrent); les cerques es
 * reparteixen entre diversos treballadors, cadascun amb la seva sessió APEX.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { concurrenciaCanal, siapFetch, textResposta } from "./parlament-siap";
import { SIAP_BASE, apexItemValue, apexRegionHtml, parseApexPage } from "./parlament-siap-core";
import { parsePaginaVideoCanal } from "./parlament-sessions-core";
import {
  CANAL_REGIO_CERCA,
  parseCercaCanal,
  rangPuntVideo,
  reproductorWatchity,
  urlCanalVideoPagina,
  urlWatchity,
  type ReproductorWatchity,
  type VideoCercaCanal,
} from "./parlament-siap-api-core";
import { afegeixError, resultatBuit, tempsEsgotat, type ContextSync, type FontSync, type ResultatSync } from "./parlament-sync-tipus";
import { perCadaConcurrent } from "./parlament-pool-core";

const json = (v: unknown): Prisma.InputJsonValue => v as Prisma.InputJsonValue;
const DIA = 24 * 3_600_000;

/** Tipologies sense debat (no tenen vídeo): preguntes per escrit, informació, peticions, tràmits interns. */
export const TIPOLOGIES_SENSE_VIDEO = ["125", "126", "280", "314", "320", "322", "323", "330", "334", "336", "337", "343", "395", "410", "455"];

/** Cerques per execució (cada cerca és una crida AJAX; la sessió APEX es reutilitza). */
const MAX_CERQUES = 120;
/** Pàgines de vídeo (HLS, Watchity) per execució */
const MAX_PAGINES = 25;

// ─── Sessió APEX del Canal (pàg. 4) ──────────────────────────────────────────

interface SessioApex {
  flowId: string;
  stepId: string;
  instance: string;
  salt: string;
  protectedValue: string;
  regions: ReturnType<typeof parseApexPage>["regions"];
  html: string;
  cookie: string;
  url: string;
}

function cookieDe(res: Response): string {
  const h = res.headers as Headers & { getSetCookie?: () => string[] };
  const all = typeof h.getSetCookie === "function" ? h.getSetCookie() : (res.headers.get("set-cookie") ?? "").split(/,(?=\s*\w+=)/);
  return all.map((c) => c.split(";")[0].trim()).filter((c) => c.startsWith("ORA_WWV")).join("; ");
}

async function obreCercaCanal(signal?: AbortSignal): Promise<SessioApex> {
  const url = `${SIAP_BASE}/ext/f?p=700:4:0`;
  const res = await siapFetch(url, { signal, headers: { Accept: "text/html,application/xhtml+xml", Referer: SIAP_BASE } });
  const html = await textResposta(res);
  const info = parseApexPage(html);
  if (!info.instance || !info.salt || !info.regions.some((r) => r.staticId === CANAL_REGIO_CERCA)) throw new Error("Sessió APEX del cercador del Canal invàlida");
  return { ...info, flowId: info.flowId || "700", stepId: info.stepId || "4", html, cookie: cookieDe(res), url: res.url || url };
}

/** Vídeos del Canal per número d'expedient ("200-00012/15"). */
export async function cercaVideosExpedient(s: SessioApex, numTram: string, signal?: AbortSignal): Promise<VideoCercaCanal[]> {
  const regio = s.regions.find((x) => x.staticId === CANAL_REGIO_CERCA)!;
  const valors: Record<string, string> = { P4_CERCA_AVANCADA: "S", P4_NUM_EXPEDIENT: numTram };
  const itemsToSubmit = regio.items.map((n) => ({ n, v: valors[n] ?? apexItemValue(s.html, n) }));
  const body = new URLSearchParams({
    p_flow_id: s.flowId,
    p_flow_step_id: s.stepId,
    p_instance: s.instance,
    p_debug: "",
    p_request: `PLUGIN=${regio.ajaxId}`,
    p_widget_action: "reset",
    x01: regio.regionId,
    p_json: JSON.stringify({ pageItems: { itemsToSubmit, protected: s.protectedValue, rowVersion: "", formRegionChecksums: [] }, salt: s.salt }),
  });
  const res = await siapFetch(`${SIAP_BASE}/ext/wwv_flow.ajax?p_context=${s.flowId}:${s.stepId}:${s.instance}`, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      Cookie: s.cookie,
      Origin: SIAP_BASE,
      Referer: s.url,
      "X-Requested-With": "XMLHttpRequest",
      Accept: "application/json, text/javascript, */*; q=0.01",
    },
    body: body.toString(),
  });
  const { html, error } = apexRegionHtml(await textResposta(res), CANAL_REGIO_CERCA);
  if (error) throw new Error(`Canal: ${error}`);
  return parseCercaCanal(html).videos;
}

// ─── Font ─────────────────────────────────────────────────────────────────────

export async function executaVideosIniciatives(ctx: ContextSync, opts: { maxCerques?: number } = {}): Promise<ResultatSync> {
  const r = resultatBuit();
  const { espaiId, legislatura, signal, log } = ctx;
  const ara = Date.now();
  const base: Prisma.ParlamentIniciativaWhereInput = { espaiId, legislatura, tipologia: { notIn: TIPOLOGIES_SENSE_VIDEO } };
  const sel = { id: true, numTram: true, propia: true, seguida: true } as const;
  const max = opts.maxCerques ?? MAX_CERQUES;
  // 1) pròpies i seguides (cada 3 dies), 2) la resta mai consultada (més recents primer), 3) obertes consultades fa més de 30 dies
  const prioritaries = await prisma.parlamentIniciativa.findMany({
    where: { ...base, OR: [{ propia: true }, { seguida: true }], AND: [{ OR: [{ videosAt: null }, { videosAt: { lt: new Date(ara - 3 * DIA) } }] }] },
    orderBy: [{ videosAt: { sort: "asc", nulls: "first" } }, { dataObertura: { sort: "desc", nulls: "last" } }],
    select: sel,
    take: max,
  });
  const noves = prioritaries.length < max
    ? await prisma.parlamentIniciativa.findMany({
        where: { ...base, videosAt: null, id: { notIn: prioritaries.map((p) => p.id) } },
        orderBy: [{ dataObertura: { sort: "desc", nulls: "last" } }],
        select: sel,
        take: max - prioritaries.length,
      })
    : [];
  const ja = new Set([...prioritaries, ...noves].map((x) => x.id));
  const velles = ja.size < max
    ? await prisma.parlamentIniciativa.findMany({
        where: { ...base, estat: { in: ["TRAMITACIO", "SENSE_DETALL"] }, videosAt: { lt: new Date(ara - 30 * DIA) }, id: { notIn: Array.from(ja) } },
        orderBy: [{ videosAt: "asc" }],
        select: sel,
        take: max - ja.size,
      })
    : [];
  const cua = [...prioritaries, ...noves, ...velles];
  if (!cua.length) {
    r.detalls = { cerques: 0, pendents: 0 };
    return r;
  }
  log(`Vídeos: ${cua.length} iniciatives a consultar (${prioritaries.length} pròpies o seguides)…`);

  const sessioVideos = new Map(
    (
      await prisma.parlamentSessioVideo.findMany({
        where: { espaiId },
        select: { videoId: true, urlHls: true, urlAudio: true, puntsVideo: true, sessioId: true },
      })
    ).map((v) => [v.videoId, v])
  );

  // Sessions APEX lliures (cada treballador en fa servir una alhora; se'n reutilitzen)
  const lliures: SessioApex[] = [];
  let cerques = 0;
  let ambVideo = 0;
  let videosNous = 0;
  let pagines = 0;
  await perCadaConcurrent(cua, concurrenciaCanal("ext"), async (ini) => {
    if (signal?.aborted) throw new Error("Sincronització cancel·lada");
    let videos: VideoCercaCanal[];
    let s: SessioApex | null = lliures.pop() ?? null;
    try {
      s ??= await obreCercaCanal(signal);
      try {
        videos = await cercaVideosExpedient(s, ini.numTram, signal);
      } catch (e) {
        if (signal?.aborted) throw e;
        // Sessió caducada o rebutjada: se n'obre una de nova i es torna a provar un cop
        s = await obreCercaCanal(signal);
        videos = await cercaVideosExpedient(s, ini.numTram, signal);
      }
      lliures.push(s);
    } catch (e) {
      if (signal?.aborted) throw e;
      afegeixError(r, `Vídeos de ${ini.numTram}: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    cerques++;
    if (cerques % 20 === 0) log(`  ${cerques} cerques…`);
    if (videos.length) ambVideo++;
    const existents = new Map(
      (await prisma.parlamentIniciativaVideo.findMany({ where: { iniciativaId: ini.id }, select: { videoId: true, urlHls: true, paginaAt: true } })).map((v) => [v.videoId, v])
    );
    for (const v of videos) {
      const sv = sessioVideos.get(v.videoId);
      const rang = sv ? rangPuntVideo(sv.puntsVideo, ini.numTram) : null;
      const dades = {
        agrupacio: v.agrupacio,
        titol: v.titol || "Vídeo del Canal Parlament",
        categoria: v.categoria,
        descripcio: v.descripcio,
        data: v.dataIso ? new Date(`${v.dataIso}T${v.hora ? `${v.hora.padStart(5, "0")}:00` : "00:00:00"}Z`) : null,
        duradaSeg: v.duradaSeg,
        signes: v.signes,
        keyframe: v.keyframe,
        ...(sv?.urlHls && { urlHls: sv.urlHls }),
        ...(sv?.urlAudio && { urlAudio: sv.urlAudio }),
        ...(rang && { iniciSeg: rang.iniciSeg, fiSeg: rang.fiSeg }),
        raw: json({ cerca: v.raw }),
      };
      const prev = existents.get(v.videoId);
      await prisma.parlamentIniciativaVideo.upsert({
        where: { iniciativaId_videoId: { iniciativaId: ini.id, videoId: v.videoId } },
        create: { iniciativaId: ini.id, videoId: v.videoId, ...dades },
        update: dades,
      });
      if (!prev) {
        videosNous++;
        r.creats++;
      }
      // Pàgina del vídeo (HLS, àudio i reproductor) per a les pròpies i seguides
      const calPagina = (ini.propia || ini.seguida) && !v.signes && !sv?.urlHls && !prev?.paginaAt && pagines < MAX_PAGINES;
      if (calPagina) {
        try {
          const res = await siapFetch(urlCanalVideoPagina(v.videoId, v.agrupacio), { signal, headers: { Accept: "text/html" } });
          const html = await textResposta(res);
          pagines++;
          const pag = parsePaginaVideoCanal(html);
          const w = reproductorWatchity(html);
          await prisma.parlamentIniciativaVideo.update({
            where: { iniciativaId_videoId: { iniciativaId: ini.id, videoId: v.videoId } },
            data: {
              urlHls: pag.urlVideo, urlAudio: pag.urlAudio, watchityId: w?.id ?? null, watchityTipus: w?.tipus ?? null, paginaAt: new Date(),
              raw: json({ cerca: v.raw, pagina: { ...pag, watchity: w, urlWatchity: w ? urlWatchity(w) : null } }),
            },
          });
        } catch (e) {
          if (signal?.aborted) throw e;
          afegeixError(r, `Pàgina del vídeo ${v.videoId}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }
    // Vídeos que ja no surten a la cerca (el Canal els ha retirat o reassignat)
    const vistos = new Set(videos.map((v) => v.videoId));
    const sobrers = Array.from(existents.keys()).filter((k) => !vistos.has(k));
    if (sobrers.length && videos.length) await prisma.parlamentIniciativaVideo.deleteMany({ where: { iniciativaId: ini.id, videoId: { in: sobrers } } });
    await prisma.parlamentIniciativa.update({ where: { id: ini.id }, data: { videosAt: new Date() } });
  }, () => tempsEsgotat(ctx));
  const pendents = await prisma.parlamentIniciativa.count({ where: { ...base, videosAt: null } });
  r.detalls = { cerques, ambVideo, videosNous, paginesVideo: pagines, pendents };
  log(`Vídeos: ${cerques} cerques, ${ambVideo} iniciatives amb vídeo (${videosNous} vídeos nous); en queden ${pendents} per consultar`);
  return r;
}

export const FONT_VIDEOS_INICIATIVES: FontSync = {
  clau: "videos-iniciatives",
  titol: "Vídeos de les iniciatives",
  descripcio:
    "Cercador del Canal Parlament per número d'expedient: enllaça a cada iniciativa els vídeos dels plens i comissions on es tracta (primer les pròpies i seguides; la resta, progressivament).",
  cadencia: "DIARIA",
  tempsMaxim: 25 * 60_000,
  // En la càrrega completa (BACKFILL) es consulten moltes més iniciatives per execució (en paral·lel, limitat pel temps)
  executa: (ctx) => executaVideosIniciatives(ctx, ctx.mode === "BACKFILL" ? { maxCerques: 3000 } : {}),
};

// ─── Lectura per a la fitxa de la iniciativa ─────────────────────────────────

export interface VideoIniciativaDTO {
  id: string;
  videoId: string;
  titol: string;
  categoria: string | null;
  descripcio: string | null;
  data: string | null;
  duradaSeg: number | null;
  signes: boolean;
  keyframe: string | null;
  urlHls: string | null;
  urlCanal: string;
  urlWatchity: string | null;
  iniciSeg: number | null;
  fiSeg: number | null;
  sessio: { id: string; organCodi: string; organNom: string; data: string } | null;
  intervencions: Array<{ orador: string; grup: string | null; tipus: string | null; offsetSeg: number; fiSeg: number | null; urlHls: string | null; diputatCodi: string | null }>;
}

export async function videosIniciativa(espaiId: string, iniciativaId: string): Promise<{ videos: VideoIniciativaDTO[]; consultatAt: string | null }> {
  const [ini, files] = await Promise.all([
    prisma.parlamentIniciativa.findUnique({ where: { id: iniciativaId }, select: { videosAt: true } }),
    prisma.parlamentIniciativaVideo.findMany({ where: { iniciativaId }, orderBy: [{ data: "desc" }, { signes: "asc" }] }),
  ]);
  const ids = files.map((f) => f.videoId);
  const sv = ids.length
    ? await prisma.parlamentSessioVideo.findMany({
        where: { espaiId, videoId: { in: ids } },
        select: {
          id: true, videoId: true, urlHls: true,
          sessio: { select: { id: true, organCodi: true, organNom: true, data: true } },
          intervencions: { orderBy: { ordre: "asc" }, select: { orador: true, grup: true, tipus: true, offsetSeg: true, fiSeg: true, urlHls: true, diputatCodi: true } },
        },
      })
    : [];
  const perVideo = new Map(sv.map((v) => [v.videoId, v]));
  return {
    consultatAt: ini?.videosAt?.toISOString() ?? null,
    videos: files.map((f) => {
      const s = perVideo.get(f.videoId);
      const dins = (o: number) => f.iniciSeg !== null && o >= f.iniciSeg - 5 && (f.fiSeg === null || o <= f.fiSeg + 5);
      const w: ReproductorWatchity | null =
        f.watchityId && (f.watchityTipus === "MEDIA_ITEM" || f.watchityTipus === "WATCHIT") ? { id: f.watchityId, tipus: f.watchityTipus } : null;
      return {
        id: f.id,
        videoId: f.videoId,
        titol: f.titol,
        categoria: f.categoria,
        descripcio: f.descripcio,
        data: f.data?.toISOString() ?? null,
        duradaSeg: f.duradaSeg,
        signes: f.signes,
        keyframe: f.keyframe,
        urlHls: f.urlHls ?? s?.urlHls ?? null,
        urlCanal: urlCanalVideoPagina(f.videoId, f.agrupacio),
        urlWatchity: w ? urlWatchity(w, f.iniciSeg ?? 0) : null,
        iniciSeg: f.iniciSeg,
        fiSeg: f.fiSeg,
        sessio: s?.sessio ? { ...s.sessio, data: s.sessio.data.toISOString() } : null,
        intervencions: f.iniciSeg !== null ? (s?.intervencions ?? []).filter((i) => dins(i.offsetSeg)).slice(0, 60) : [],
      };
    }),
  };
}
