/**
 * Altaveu v2 — font PLE_MUNICIPAL (paquet D; docs/altaveu/v2-pla.md §8).
 * Port de la lògica de consistori, regidors i segments de la V1
 * (lib/altaveu-db.ts) + resolució amb reutilització i ampliació de trossos.
 * NOMÉS servidor.
 *
 * Temps del recurs = temps del ple. El fitxer comença a `origenInici`
 * (= fitxerOffset): ampliar el tros no invalida cap edició.
 */

import type { MunicipiGrup, MunicipiRegidor, MunicipiRegidorAdscripcio, Prisma, VideoRecurs } from "@prisma/client";
import { prisma } from "../../prisma";
import { GRUP_NO_ADSCRIT, dataReferenciaPle, grupEnData, mapaDe, regidorDelSegment, type Regidor } from "../../municipi-grups";
import { serialitzarRegidor } from "../../municipi-grups-db";
import fs from "fs/promises";
import { esPleYoutube, type PleTranscripcio } from "../../municipi-plens";
import { comprovaUrlDirecta } from "../../municipi-plens-pipeline";
import { resolvePhysicalPath } from "../../drive-storage";
import { DURADA_MIN, type ParaulesPle, type RegidorRetol, type SegmentContext } from "../base";
import type { ContextAltaveu } from "../acces";
import type { OrigenRecursInput, RegidorContext } from "../api";
import { fusionaIntervals, intervalAmbMarge } from "../preparacio/ffmpeg";
import { ErrorFont, configRecursos, decideixTros, hashOrigen, hms, nomNet } from "./comu";
import type { EntradaPreparacio, FontRecursos } from "./index";

// ─── Consistori (regidors i grups) ────────────────────────────────────────────

export interface Consistori {
  regidors: Map<string, Regidor>;
  grups: Map<string, MunicipiGrup>;
}

export async function carregarConsistori(espaiId: string): Promise<Consistori> {
  const [regidors, grups] = await Promise.all([
    prisma.municipiRegidor.findMany({ where: { espaiId }, include: { adscripcions: true }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] }),
    prisma.municipiGrup.findMany({ where: { espaiId } }),
  ]);
  return {
    regidors: new Map(regidors.map((r: MunicipiRegidor & { adscripcions: MunicipiRegidorAdscripcio[] }) => [r.id, serialitzarRegidor(r)])),
    grups: new Map(grups.map((g) => [g.id, g])),
  };
}

export function dataPleDe(ple: { dataPle: Date | null; periodeAny: number | null; periodeMes: number | null }): Date | null {
  return dataReferenciaPle({ dataPle: ple.dataPle?.toISOString() ?? null, periodeAny: ple.periodeAny, periodeMes: ple.periodeMes });
}

/** Grup d'un regidor el dia del ple (null si no en tenia o era no adscrit). */
export function grupDelRegidor(c: Consistori, regidorId: string, data: Date | null): MunicipiGrup | null {
  const r = c.regidors.get(regidorId);
  if (!r) return null;
  const g = grupEnData(r, data);
  return g && g !== GRUP_NO_ADSCRIT ? c.grups.get(g) ?? null : null;
}

/** Regidor amb el grup del dia del ple (ProjecteDetall.context.regidors). */
export function regidorContext(c: Consistori, regidorId: string, data: Date | null): RegidorContext | null {
  const r = c.regidors.get(regidorId);
  if (!r) return null;
  const g = grupDelRegidor(c, regidorId, data);
  return { id: r.id, nom: r.nom, carrec: r.carrec, grup: g ? { id: g.id, nom: g.nom, sigles: g.sigles, color: g.color } : null };
}

/** Tots els regidors del consistori amb el grup del dia del ple. */
export function regidorsContext(c: Consistori, data: Date | null): RegidorContext[] {
  return Array.from(c.regidors.keys())
    .map((id) => regidorContext(c, id, data))
    .filter((r): r is RegidorContext => !!r);
}

/** Regidors per als rètols automàtics: «Càrrec · SIGLES» i el color del grup el dia del ple. */
export function regidorsRetol(c: Consistori, data: Date | null): RegidorRetol[] {
  return Array.from(c.regidors.values()).map((r) => {
    const g = grupDelRegidor(c, r.id, data);
    const noAdscrit = grupEnData(r, data) === GRUP_NO_ADSCRIT;
    const grup = g ? g.sigles || g.nom : noAdscrit ? "No adscrit/a" : null;
    return { id: r.id, nom: r.nom, linia2: [r.carrec, grup].filter(Boolean).join(" · ") || undefined, color: g?.color ?? "#64748B" };
  });
}

// ─── Transcripció ─────────────────────────────────────────────────────────────

export interface PleTranscrit {
  id: string;
  transcripcio: unknown;
  parlantsRegidors: unknown;
  segmentsRegidors: unknown;
}

/** Segments de la transcripció que intersequen [a, b], amb el regidor efectiu i les paraules. */
export async function segmentsContext(ple: PleTranscrit, a: number, b: number): Promise<{ segments: SegmentContext[]; paraulesReals: boolean }> {
  const t = ple.transcripcio as PleTranscripcio | null;
  if (!t?.segments?.length) return { segments: [], paraulesReals: false };
  const pr = mapaDe(ple.parlantsRegidors);
  const sr = mapaDe(ple.segmentsRegidors);
  const par = await prisma.municipiPleParaules.findUnique({ where: { pleId: ple.id }, select: { dades: true } }).catch(() => null);
  const dades = par?.dades as ParaulesPle | null | undefined;
  const ps = dades?.versio === 1 && Array.isArray(dades.segments) && dades.segments.length === t.segments.length ? dades.segments : null;
  const out: SegmentContext[] = [];
  t.segments.forEach((s, idx) => {
    if (s.end < a || s.start > b) return;
    out.push({ idx, start: s.start, end: s.end, text: s.text, speaker: s.speaker, regidorId: regidorDelSegment(idx, s, pr, sr), paraules: ps?.[idx] ?? null });
  });
  return { segments: out, paraulesReals: out.some((s) => s.paraules && s.paraules.length) };
}

/** Regidor que parla més estona dins de [a, b] (per al filtre i el nom de fitxer). */
export function regidorPrincipal(segments: SegmentContext[], a: number, b: number): string | null {
  const temps = new Map<string, number>();
  for (const s of segments) {
    if (!s.regidorId) continue;
    const d = Math.min(b, s.end) - Math.max(a, s.start);
    if (d > 0) temps.set(s.regidorId, (temps.get(s.regidorId) ?? 0) + d);
  }
  let millor: string | null = null;
  let max = 0;
  temps.forEach((d, id) => {
    if (d > max) {
      max = d;
      millor = id;
    }
  });
  return millor;
}

/** Títol llegible d'un ple per als noms de recurs. */
export function titolPle(ple: { titol: string | null; dataPle: Date | null; periodeAny: number | null; periodeMes: number | null }): string {
  if (ple.titol?.trim()) return ple.titol.trim();
  const d = dataPleDe(ple);
  if (!d) return "Ple";
  const mesos = ["gener", "febrer", "març", "abril", "maig", "juny", "juliol", "agost", "setembre", "octubre", "novembre", "desembre"];
  return `Ple de ${mesos[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

// ─── Font ─────────────────────────────────────────────────────────────────────

export type InputPleMunicipal = Extract<OrigenRecursInput, { tipus: "PLE_MUNICIPAL" }> & { nom?: string };

const SELECT_PLE = {
  id: true,
  espaiId: true,
  font: true,
  youtubeUrl: true,
  youtubeId: true,
  titol: true,
  dataPle: true,
  periodeAny: true,
  periodeMes: true,
  duradaSegons: true,
} satisfies Prisma.MunicipiPleSelect;

/** Espai (id) d'un slug entre els de l'usuari, o null. */
export function espaiDeSlug(ctx: ContextAltaveu, slug: string): { id: string; nivell: string } | null {
  for (const [id, e] of Array.from(ctx.espais.entries())) if (e.slug === slug) return { id, nivell: e.nivell };
  return null;
}

export const fontPleMunicipal: FontRecursos<InputPleMunicipal> = {
  origen: "PLE_MUNICIPAL",

  async resol(ctx, input) {
    const espai = espaiDeSlug(ctx, input.slug);
    if (!espai) throw new ErrorFont("Ple no trobat", 404, "NOT_FOUND");
    if (espai.nivell !== "EDIT") throw new ErrorFont("No tens permís per crear clips d'Altaveu en aquest espai", 403, "FORBIDDEN");
    // Seguretat (S12): els talls de ple porten la transcripció (subtítols): cal el permís municipal `plens`
    if (!ctx.espais.get(espai.id)?.plens) throw new ErrorFont("No tens accés als plens d'aquest municipi", 403, "FORBIDDEN");
    const ple = await prisma.municipiPle.findFirst({ where: { id: input.pleId, espaiId: espai.id }, select: SELECT_PLE });
    if (!ple) throw new ErrorFont("Ple no trobat", 404, "NOT_FOUND");
    if (!ple.youtubeUrl) throw new ErrorFont("Aquest ple no té vídeo", 409, "SENSE_VIDEO");
    const cfg = configRecursos();
    const durPle = ple.duradaSegons || null;
    const inici = Math.max(0, input.inici);
    const fi = durPle ? Math.min(durPle, input.fi) : input.fi;
    if (!(fi - inici >= DURADA_MIN)) throw new ErrorFont("L'interval no és vàlid", 422, "INVALID_INTERVAL");
    if (fi - inici > cfg.maxTall) throw new ErrorFont(`Un tall pot durar com a màxim ${Math.round(cfg.maxTall / 60)} minuts`, 422, "TOO_LONG");
    const demanat = intervalAmbMarge(inici, fi, durPle, cfg.marge);

    const candidats = await prisma.videoRecurs.findMany({
      where: {
        origenTipus: "PLE_MUNICIPAL",
        pleId: ple.id,
        espaiMunicipalId: espai.id,
        estat: { in: ["LLEST", "PENDENT", "DESCARREGANT", "PREPARANT", "AMPLIANT"] },
        OR: [{ visibilitat: { not: "PRIVAT" } }, { propietariId: ctx.userId }],
      },
      select: { id: true, estat: true, origenInici: true, origenFi: true },
      orderBy: { updatedAt: "desc" },
      take: 50,
    });
    const d = decideixTros(candidats, { inici, fi }, demanat, { marge: cfg.marge, maxTros: cfg.maxTros });
    if (d.tipus === "reutilitza") return { reutilitza: d.id };
    if (d.tipus === "amplia") return { reutilitza: d.id, ampliar: { inici: d.inici, fi: d.fi } };

    const consistori = await carregarConsistori(espai.id);
    const data = dataPleDe(ple);
    const titol = titolPle(ple);
    const crear: Prisma.VideoRecursCreateInput = {
      tipus: "VIDEO",
      nom: nomNet(input.nom || `${titol} · ${hms(inici)}`),
      propietari: { connect: { id: ctx.userId } },
      espaiMunicipal: { connect: { id: espai.id } },
      visibilitat: "ESPAI",
      origenTipus: "PLE_MUNICIPAL",
      origenRef: ple.id,
      origenInici: demanat.inici,
      origenFi: demanat.fi,
      fitxerOffset: demanat.inici,
      ple: { connect: { id: ple.id } },
      hashOrigen: hashOrigen("PLE_MUNICIPAL", ple.id, demanat.inici, demanat.fi),
      origenMeta: {
        titol,
        dataPle: data?.toISOString() ?? null,
        youtubeId: esPleYoutube(ple) ? ple.youtubeId : null,
        youtubeUrl: ple.youtubeUrl,
        duradaOrigen: durPle,
        regidors: regidorsContext(consistori, data),
      } as unknown as Prisma.InputJsonValue,
      teVideo: true,
      teAudio: true,
      estat: "PENDENT",
      fase: "A la cua",
    };
    return { crear };
  },

  async entrada(recurs: VideoRecurs): Promise<EntradaPreparacio> {
    const ple = recurs.pleId
      ? await prisma.municipiPle.findUnique({ where: { id: recurs.pleId }, select: { youtubeUrl: true, font: true, videoEstat: true, videoPath: true } })
      : null;
    if (!ple?.youtubeUrl) throw new Error("El ple ja no existeix o no té vídeo");
    const inici = recurs.origenInici ?? undefined;
    const fi = recurs.origenFi ?? undefined;
    // Còpia local al Drive (lib/municipi-plens-videos.ts): més ràpida i no depèn de l'origen
    if (ple.videoEstat === "COMPLETAT" && ple.videoPath) {
      const abs = resolvePhysicalPath(ple.videoPath);
      if (await fs.stat(abs).then((st) => st.isFile()).catch(() => false)) return { tipus: "fitxer", path: abs, inici, fi };
    }
    // Enllaç directe (mp4, HLS...): ffmpeg el llegeix, després de comprovar que el host és públic (SSRF)
    if (!esPleYoutube(ple)) return { tipus: "url", url: await comprovaUrlDirecta(ple.youtubeUrl), inici, fi };
    return { tipus: "ytdlp", url: ple.youtubeUrl, inici, fi };
  },

  async transcripcio(recurs: VideoRecurs) {
    if (!recurs.pleId) return null;
    const ple = await prisma.municipiPle.findUnique({ where: { id: recurs.pleId }, select: { id: true, transcripcio: true, parlantsRegidors: true, segmentsRegidors: true } });
    if (!ple) return null;
    const a = recurs.origenInici ?? 0;
    const b = recurs.origenFi ?? Number.MAX_SAFE_INTEGER;
    const { segments } = await segmentsContext(ple, a, b);
    if (!segments.length) return null;
    const parla = fusionaIntervals(segments.filter((s) => s.text.trim()).map((s) => [Math.max(a, s.start), Math.min(b, s.end)] as [number, number]));
    return { segments, parla };
  },
};
