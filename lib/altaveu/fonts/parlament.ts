/**
 * Altaveu v2 — font PLE_PARLAMENT (paquet D; docs/altaveu/v2-pla.md §8 i §3.5).
 * MVP: només vídeos amb còpia local (ParlamentSessioVideo.fitxerEstat = COMPLETAT).
 * La retransmissió és pública: el recurs no queda restringit a l'espai
 * parlamentari (només es desa `espaiParlamentId` per filtrar). NOMÉS servidor.
 */

import type { Prisma, VideoRecurs } from "@prisma/client";
import { prisma } from "../../prisma";
import { resolvePhysicalPath } from "../../drive-storage";
import { canEnterParlament, getParlamentAccess, potSobreOrgan } from "../../parlament-espai-access";
import { DURADA_MIN, type SegmentContext } from "../base";
import { potCrear, type ContextAltaveu } from "../acces";
import type { OrigenRecursInput } from "../api";
import { fusionaIntervals, intervalAmbMarge } from "../preparacio/ffmpeg";
import { ErrorFont, configRecursos, decideixTros, hashOrigen, hms, nomNet } from "./comu";
import type { EntradaPreparacio, FontRecursos } from "./index";

export type InputParlament = Extract<OrigenRecursInput, { tipus: "PLE_PARLAMENT" }> & { nom?: string };

/** Accés de lectura a un vídeo del Parlament (sessió del ple: plens.veure; la resta: comissions.veure). */
export async function videoParlamentAccessible(ctx: Pick<ContextAltaveu, "userId" | "role" | "municipiOnly">, slug: string, videoId: string) {
  if (ctx.municipiOnly) return null;
  const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { mcpOnly: true } }).catch(() => null);
  const access = await getParlamentAccess({ id: ctx.userId, role: ctx.role, municipiOnly: ctx.municipiOnly, mcpOnly: !!u?.mcpOnly }, slug);
  if (!access || !canEnterParlament(access)) return null;
  const v = await prisma.parlamentSessioVideo.findFirst({
    where: { id: videoId, espaiId: access.espai.id },
    select: {
      id: true, espaiId: true, titol: true, data: true, duradaSeg: true, fitxerPath: true, fitxerEstat: true, sessioId: true, videoId: true, agrupacio: true,
      sessio: { select: { organCodi: true, organNom: true } },
    },
  });
  if (!v) return null;
  const organ = v.sessio?.organCodi ?? null;
  if (!potSobreOrgan(access, [organ === "46" ? "plens.veure" : "comissions.veure"], [organ])) return null;
  return { video: v, espai: access.espai };
}

export const fontParlament: FontRecursos<InputParlament> = {
  origen: "PLE_PARLAMENT",

  async resol(ctx, input) {
    if (!potCrear(ctx, null)) throw new ErrorFont("No tens permís per importar a Altaveu", 403, "FORBIDDEN");
    const r = await videoParlamentAccessible(ctx, input.slug, input.videoId);
    if (!r) throw new ErrorFont("Vídeo no trobat", 404, "NOT_FOUND");
    const v = r.video;
    if (v.fitxerEstat !== "COMPLETAT" || !v.fitxerPath) throw new ErrorFont("Aquest vídeo encara no s'ha descarregat a Clio", 409, "SENSE_FITXER_LOCAL");
    const cfg = configRecursos();
    const durada = v.duradaSeg || null;
    const inici = Math.max(0, input.inici);
    const fi = durada ? Math.min(durada, input.fi) : input.fi;
    if (!(fi - inici >= DURADA_MIN)) throw new ErrorFont("L'interval no és vàlid", 422, "INVALID_INTERVAL");
    if (fi - inici > cfg.maxTall) throw new ErrorFont(`Un tall pot durar com a màxim ${Math.round(cfg.maxTall / 60)} minuts`, 422, "TOO_LONG");
    const demanat = intervalAmbMarge(inici, fi, durada, Math.min(cfg.marge, 30));

    const candidats = await prisma.videoRecurs.findMany({
      where: { origenTipus: "PLE_PARLAMENT", origenRef: v.id, propietariId: ctx.userId, estat: { in: ["LLEST", "PENDENT", "DESCARREGANT", "PREPARANT", "AMPLIANT"] } },
      select: { id: true, estat: true, origenInici: true, origenFi: true },
      orderBy: { updatedAt: "desc" },
      take: 50,
    });
    const d = decideixTros(candidats, { inici, fi }, demanat, { marge: cfg.marge, maxTros: cfg.maxTros });
    if (d.tipus === "reutilitza") return { reutilitza: d.id };
    if (d.tipus === "amplia") return { reutilitza: d.id, ampliar: { inici: d.inici, fi: d.fi } };

    const intervencions = await prisma.parlamentIntervencioVideo.findMany({
      where: { videoId: v.id, offsetSeg: { lte: Math.ceil(demanat.fi) } },
      select: { orador: true, grup: true, diputatCodi: true, grupCodi: true, offsetSeg: true, fiSeg: true, duradaSeg: true, tipus: true },
      orderBy: { ordre: "asc" },
      take: 500,
    });
    const retols = intervencions
      .map((i) => ({ orador: i.orador, grup: i.grup, diputatCodi: i.diputatCodi, grupCodi: i.grupCodi, tipus: i.tipus, inici: i.offsetSeg, fi: i.fiSeg ?? i.offsetSeg + (i.duradaSeg ?? 0) }))
      .filter((i) => i.fi > demanat.inici && i.inici < demanat.fi);

    const crear: Prisma.VideoRecursCreateInput = {
      tipus: "VIDEO",
      nom: nomNet(input.nom || `${v.titol} · ${hms(inici)}`),
      propietari: { connect: { id: ctx.userId } },
      espaiParlamentId: v.espaiId,
      visibilitat: "PRIVAT",
      origenTipus: "PLE_PARLAMENT",
      origenRef: v.id,
      sessioVideoId: v.id,
      origenInici: demanat.inici,
      origenFi: demanat.fi,
      fitxerOffset: demanat.inici,
      hashOrigen: hashOrigen("PLE_PARLAMENT", v.id, demanat.inici, demanat.fi),
      origenMeta: {
        titol: v.titol,
        data: v.data.toISOString(),
        organ: v.sessio?.organNom ?? null,
        sessioId: v.sessioId,
        canalVideoId: v.videoId,
        duradaOrigen: durada,
        intervencions: retols,
        atribucio: "Canal Parlament",
      } as Prisma.InputJsonValue,
      teVideo: true,
      teAudio: true,
      estat: "PENDENT",
      fase: "A la cua",
    };
    return { crear };
  },

  async entrada(recurs: VideoRecurs): Promise<EntradaPreparacio> {
    const v = recurs.sessioVideoId ? await prisma.parlamentSessioVideo.findUnique({ where: { id: recurs.sessioVideoId }, select: { fitxerPath: true, fitxerEstat: true } }) : null;
    if (!v?.fitxerPath || v.fitxerEstat !== "COMPLETAT") throw new Error("La còpia local del vídeo del Parlament ja no és disponible");
    return { tipus: "fitxer", path: resolvePhysicalPath(v.fitxerPath), inici: recurs.origenInici ?? undefined, fi: recurs.origenFi ?? undefined };
  },

  async transcripcio(recurs: VideoRecurs) {
    if (!recurs.sessioVideoId) return null;
    const t = await prisma.parlamentTranscripcioIa.findUnique({ where: { videoId: recurs.sessioVideoId }, select: { estat: true, transcripcio: true, atribucio: true, parlantsManual: true } });
    if (!t || t.estat !== "COMPLETAT" || !t.transcripcio) return null;
    const segs = (t.transcripcio as { segments?: Array<{ start: number; end: number; speaker: string | null; text: string; words?: Array<{ start: number; end: number; word: string }> }> }).segments ?? [];
    const manual = (t.parlantsManual ?? {}) as Record<string, { nom?: string | null }>;
    const auto = ((t.atribucio as { parlants?: Record<string, { nom?: string | null }> } | null)?.parlants ?? {}) as Record<string, { nom?: string | null }>;
    const a = recurs.origenInici ?? 0;
    const b = recurs.origenFi ?? Number.MAX_SAFE_INTEGER;
    const segments: SegmentContext[] = [];
    segs.forEach((s, idx) => {
      if (s.end < a || s.start > b || !s.text?.trim()) return;
      const nom = s.speaker ? manual[s.speaker]?.nom || auto[s.speaker]?.nom || s.speaker : null;
      segments.push({
        idx,
        start: s.start,
        end: s.end,
        text: s.text,
        speaker: nom,
        regidorId: null,
        paraules: s.words?.length ? s.words.map((w) => [w.start, w.end, w.word] as [number, number, string]) : null,
      });
    });
    if (!segments.length) return null;
    return { segments, parla: fusionaIntervals(segments.map((s) => [Math.max(a, s.start), Math.min(b, s.end)] as [number, number])) };
  },
};
