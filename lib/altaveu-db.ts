/**
 * Altaveu — consultes i serialització de clips i exportacions per a l'API.
 * NOMÉS servidor. Tipus de resposta: lib/altaveu.ts.
 */

import type { MunicipiGrup, MunicipiRegidor, MunicipiRegidorAdscripcio, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import {
  esFormat,
  migrarEdicio,
  nomFitxerExport,
  edicioPerDefecte,
  type ClipDetall,
  type ClipEstat,
  type ClipRegidor,
  type ClipResum,
  type EdicioClip,
  type ExportEstat,
  type ExportResum,
  type FormatClip,
  type OrigenTipus,
  type ParaulesPle,
  type RegidorRetol,
  type SegmentContext,
  type SpriteMeta,
} from "./altaveu";
import { GRUP_NO_ADSCRIT, dataReferenciaPle, grupEnData, mapaDe, regidorDelSegment, type Regidor } from "./municipi-grups";
import { serialitzarRegidor } from "./municipi-grups-db";
import type { PleTranscripcio } from "./municipi-plens";
import { altaveuConfig, hashRender, posicionsCua } from "./altaveu-pipeline";
import { canMunicipi, type MunicipiAccess } from "./municipi-access";

// ─── Selects ──────────────────────────────────────────────────────────────────

export const CLIP_INCLUDE = {
  ple: { select: { id: true, titol: true, dataPle: true, youtubeId: true, periodeAny: true, periodeMes: true, duradaSegons: true } },
  autor: { select: { id: true, name: true } },
  exportacions: { orderBy: { createdAt: "desc" } },
} satisfies Prisma.MunicipiClipInclude;

export type ClipRow = Prisma.MunicipiClipGetPayload<{ include: typeof CLIP_INCLUDE }>;
type ExportRow = ClipRow["exportacions"][number];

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

function dataPleDe(ple: { dataPle: Date | null; periodeAny: number | null; periodeMes: number | null }): Date | null {
  return dataReferenciaPle({ dataPle: ple.dataPle?.toISOString() ?? null, periodeAny: ple.periodeAny, periodeMes: ple.periodeMes });
}

/** Grup d'un regidor el dia del ple (null si no en tenia o era no adscrit). */
export function grupDelRegidor(c: Consistori, regidorId: string, data: Date | null): MunicipiGrup | null {
  const r = c.regidors.get(regidorId);
  if (!r) return null;
  const g = grupEnData(r, data);
  return g && g !== GRUP_NO_ADSCRIT ? c.grups.get(g) ?? null : null;
}

export function clipRegidor(c: Consistori, regidorId: string, data: Date | null): ClipRegidor | null {
  const r = c.regidors.get(regidorId);
  if (!r) return null;
  const g = grupDelRegidor(c, regidorId, data);
  return { id: r.id, nom: r.nom, carrec: r.carrec, grup: g ? { id: g.id, nom: g.nom, sigles: g.sigles, color: g.color } : null };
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
    out.push({
      idx,
      start: s.start,
      end: s.end,
      text: s.text,
      speaker: s.speaker,
      regidorId: regidorDelSegment(idx, s, pr, sr),
      paraules: ps?.[idx] ?? null,
    });
  });
  return { segments: out, paraulesReals: out.some((s) => s.paraules && s.paraules.length) };
}

/**
 * Edició per defecte d'un clip nou: subtítols de la transcripció (paraules si
 * n'hi ha), rètols automàtics amb el grup el dia del ple.
 */
export async function construirEdicio(
  ple: PleTranscrit & { dataPle: Date | null; periodeAny: number | null; periodeMes: number | null },
  consistori: Consistori,
  op: Omit<Parameters<typeof edicioPerDefecte>[0], "segments" | "regidors">,
): Promise<EdicioClip> {
  const { segments } = await segmentsContext(ple, op.inici - 1, op.fi + 1);
  return edicioPerDefecte({ ...op, segments, regidors: regidorsRetol(consistori, dataPleDe(ple)) });
}

// ─── Serialització ────────────────────────────────────────────────────────────

function base(slug: string, clipId: string): string {
  return `/api/municipi/${encodeURIComponent(slug)}/altaveu/clips/${encodeURIComponent(clipId)}`;
}

export function edicioDe(raw: unknown): EdicioClip | null {
  try {
    return migrarEdicio(raw);
  } catch {
    return null;
  }
}

export function exportResum(
  e: ExportRow,
  clip: { id: string; titol: string | null; fontInici: number | null; regidorId: string | null; ple: { dataPle: Date | null; titol: string | null } },
  slug: string,
  edicioActual: EdicioClip | null,
  regidorNom: string | null,
): ExportResum {
  const format: FormatClip = esFormat(e.format) ? e.format : "9:16";
  const b = `${base(slug, clip.id)}/exportacions/${encodeURIComponent(e.id)}`;
  const completat = e.estat === "COMPLETAT" && !!e.path;
  const desactualitzada = !!edicioActual && e.estat !== "ERROR" && e.estat !== "CANCELLAT" && hashRender(edicioActual, format, clip.fontInici) !== e.edicioHash;
  const ganxo = edicioDe(e.edicio)?.textos.find((t) => t.tipus === "ganxo" || t.tipus === "titol")?.text;
  return {
    id: e.id,
    format,
    estat: e.estat as ExportEstat,
    progres: e.progres,
    fase: e.fase,
    error: e.error,
    mida: e.mida,
    durada: e.durada,
    amplada: e.amplada,
    alcada: e.alcada,
    desactualitzada,
    url: completat ? `${b}/fitxer` : null,
    descarregaUrl: completat ? `${b}/fitxer?descarrega=1` : null,
    srtUrl: completat && e.srtPath ? `${b}/srt` : null,
    posterUrl: completat && e.posterPath ? `${b}/fitxer?poster=1` : null,
    nomFitxer: nomFitxerExport({ data: clip.ple.dataPle?.toISOString() ?? null, regidor: regidorNom, titol: ganxo || clip.titol || clip.ple.titol, format }),
    createdAt: e.createdAt.toISOString(),
    completatAt: e.completatAt?.toISOString() ?? null,
  };
}

export function clipResum(row: ClipRow, consistori: Consistori, slug: string, posicions: Map<string, number>, edicio?: EdicioClip | null): ClipResum {
  const data = dataPleDe(row.ple);
  const ed = edicio === undefined ? edicioDe(row.edicio) : edicio;
  const reg = row.regidorId ? clipRegidor(consistori, row.regidorId, data) : null;
  return {
    id: row.id,
    titol: row.titol,
    estat: row.estat as ClipEstat,
    progres: row.progres,
    fase: row.fase,
    error: row.error,
    posicioCua: row.estat === "PENDENT" ? posicions.get(row.id) ?? null : null,
    origenTipus: row.origenTipus as OrigenTipus,
    origenInici: row.origenInici,
    origenFi: row.origenFi,
    ple: { id: row.ple.id, titol: row.ple.titol, dataPle: row.ple.dataPle?.toISOString() ?? null, youtubeId: row.ple.youtubeId },
    regidor: reg ? { id: reg.id, nom: reg.nom, grup: reg.grup ? { nom: reg.grup.nom, sigles: reg.grup.sigles, color: reg.grup.color } : null } : null,
    tallInici: row.tallInici,
    tallFi: row.tallFi,
    duradaSegons: row.duradaSegons,
    formatActiu: ed?.formatActiu ?? "9:16",
    posterUrl: row.posterPath ? `${base(slug, row.id)}/media/poster` : null,
    autor: row.autor ? { id: row.autor.id, name: row.autor.name ?? "" } : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    exportacions: row.exportacions.map((e) => exportResum(e, row, slug, ed, reg?.nom ?? null)),
  };
}

export async function clipDetall(
  row: ClipRow,
  consistori: Consistori,
  slug: string,
  posicions: Map<string, number>,
  permisos: { editar: boolean; eliminar: boolean },
): Promise<ClipDetall> {
  const edicio = edicioDe(row.edicio);
  const resum = clipResum(row, consistori, slug, posicions, edicio);
  const b = base(slug, row.id);
  const cfg = altaveuConfig();

  const ple = await prisma.municipiPle.findUnique({
    where: { id: row.pleId },
    select: { id: true, transcripcio: true, parlantsRegidors: true, segmentsRegidors: true },
  });
  const teFont = row.fontInici !== null && row.fontFi !== null && !!row.proxyPath;
  const a = teFont ? row.fontInici! : Math.max(0, row.tallInici - cfg.marge);
  const z = teFont ? row.fontFi! : row.tallFi + cfg.marge;
  const ctx = ple ? await segmentsContext(ple, a, z) : { segments: [], paraulesReals: false };

  const data = dataPleDe(row.ple);
  const regidors = Array.from(consistori.regidors.keys())
    .map((id) => clipRegidor(consistori, id, data))
    .filter((r): r is ClipRegidor => !!r);

  return {
    ...resum,
    edicio: edicio ?? edicioPerDefecte({ inici: row.tallInici, fi: row.tallFi }),
    revisio: row.revisio,
    font: teFont
      ? {
          inici: row.fontInici!,
          fi: row.fontFi!,
          amplada: row.fontAmplada ?? 1920,
          alcada: row.fontAlcada ?? 1080,
          fps: row.fontFps,
          proxyUrl: `${b}/media/proxy`,
          fontUrl: `${b}/media/font`,
          spriteUrl: row.spritePath ? `${b}/media/sprite` : null,
          spriteMeta: (row.spriteMeta as SpriteMeta | null) ?? null,
          onaUrl: row.onaPath ? `${b}/media/ona` : null,
        }
      : null,
    plans: Array.isArray(row.plans) ? (row.plans as unknown[]).filter((x): x is number => typeof x === "number") : [],
    context: { inici: a, fi: z, segments: ctx.segments, paraulesReals: ctx.paraulesReals },
    duradaPle: row.ple.duradaSegons,
    regidors,
    exportarEnLlest: row.exportarEnLlest.filter(esFormat),
    permisos,
  };
}

// ─── Ajudes per a les rutes ───────────────────────────────────────────────────

export const ID_RE = /^[a-z0-9]{10,40}$/i;

export async function trobaClip(espaiId: string, id: string): Promise<ClipRow | null> {
  if (!ID_RE.test(id)) return null;
  return prisma.municipiClip.findFirst({ where: { id, espaiId }, include: CLIP_INCLUDE });
}

/** Permisos sobre un clip: editar (altaveu EDIT) i eliminar (autor o altaveu.eliminar). */
export function permisosClip(access: MunicipiAccess, userId: string, autorId: string | null): { editar: boolean; eliminar: boolean } {
  const editar = canMunicipi(access, "altaveu", "EDIT");
  return { editar, eliminar: editar && (autorId === userId || canMunicipi(access, "altaveu.eliminar", "EDIT")) };
}

export async function detallPerApi(row: ClipRow, access: MunicipiAccess, userId: string): Promise<ClipDetall> {
  const [consistori, posicions] = await Promise.all([carregarConsistori(row.espaiId), posicionsCua()]);
  return clipDetall(row, consistori, access.espai.slug, posicions, permisosClip(access, userId, row.autorId));
}

export async function resumPerApi(row: ClipRow, slug: string): Promise<ClipResum> {
  const [consistori, posicions] = await Promise.all([carregarConsistori(row.espaiId), posicionsCua()]);
  return clipResum(row, consistori, slug, posicions);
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
