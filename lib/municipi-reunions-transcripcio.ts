/**
 * Reunions — lectura i correcció de la transcripció (assignació de parlants,
 * correccions de text, historial de versions i exportació). NOMÉS servidor.
 * El fan servir les rutes /api/municipi/[slug]/reunions/[id]/transcripcio/* i
 * les eines MCP.
 *
 * Correccions: `Correccio` de lib/municipi-plens-ia.ts, amb `regidorId` =
 * participantId de la reunió, i aplicarCorreccions de
 * lib/municipi-plens-correccions.ts.
 */

import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { mapaDe } from "./municipi-grups";
import { aplicarCorreccions, previsualitzarCorreccions, type CanviTranscripcio } from "./municipi-plens-correccions";
import { correccioSchema, type Correccio } from "./municipi-plens-ia";
import { transcripcioASrt, transcripcioATxt, type PleTranscripcio } from "./municipi-plens";
import { ReunioError } from "./municipi-reunions-server";
import { calcularEstadistiques, type TranscripcioReunio } from "./municipi-reunions";
import { ajustarParaulesDivisions, paraulesCompatibles, resoldreParlantsExport, type ParaulesReunio } from "./municipi-reunions-audio";

/** Correccions que canvien el text o els segments: arxiven la versió anterior. */
const TIPUS_AMB_ARXIU: Correccio["tipus"][] = ["TEXT", "SUBSTITUIR", "DIVIDIR"];
/** No s'arxiva si el mateix usuari ja n'ha arxivat una fa menys d'això (retocs seguits). */
const AGRUPAR_ARXIU_MS = 10 * 60_000;

const speakerRe = /^[A-Za-z0-9_ -]{1,40}$/;
const idParticipant = z.string().min(1).max(60);

export const patchTranscripcioSchema = z.object({
  versio: z.number().int().min(0),
  correccions: z.array(correccioSchema).max(2000).optional(),
  /** SPEAKER_xx → participantId (null treu l'assignació) */
  parlants: z
    .record(z.string().regex(speakerRe), idParticipant.nullable())
    .refine((r) => Object.keys(r).length <= 100, "Massa parlants")
    .optional(),
  /** índex de segment → participantId, "" = no identificat, null = treu la correcció */
  segments: z
    .record(z.string().regex(/^\d{1,6}$/), z.union([idParticipant, z.literal("")]).nullable())
    .refine((r) => Object.keys(r).length <= 20_000, "Massa segments")
    .optional(),
  motiu: z.string().trim().max(300).optional(),
});
export type PatchTranscripcio = z.infer<typeof patchTranscripcioSchema>;

function transcripcioDe(raw: unknown): PleTranscripcio | null {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as PleTranscripcio).segments)) return null;
  return raw as PleTranscripcio;
}

/** GET /transcripcio: transcripció, assignacions i estadístiques (sense paraules). null si no n'hi ha gravació. */
export async function carregarTranscripcioReunio(reunioId: string): Promise<TranscripcioReunio | null> {
  const [g, participants] = await Promise.all([
    prisma.municipiReunioGravacio.findUnique({
      where: { reunioId },
      select: { versio: true, transcripcio: true, parlantsParticipants: true, segmentsParticipants: true, gravacioIniciAt: true },
    }),
    prisma.municipiReunioParticipant.findMany({ where: { reunioId }, select: { id: true, grupParlantsId: true } }),
  ]);
  if (!g) return null;
  const t = transcripcioDe(g.transcripcio);
  return {
    versio: g.versio,
    transcripcio: t,
    parlantsParticipants: mapaDe(g.parlantsParticipants),
    segmentsParticipants: mapaDe(g.segmentsParticipants),
    estadistiques: calcularEstadistiques(t, g.parlantsParticipants, g.segmentsParticipants, participants),
    gravacioIniciAt: g.gravacioIniciAt?.toISOString() ?? null,
  };
}

/** Temps per paraula (només si encara corresponen als segments actuals). */
export async function paraulesReunio(reunioId: string): Promise<{ versio: number; paraules: ParaulesReunio | null }> {
  const g = await prisma.municipiReunioGravacio.findUnique({ where: { reunioId }, select: { versio: true, transcripcio: true, paraules: true } });
  if (!g) return { versio: 0, paraules: null };
  const t = transcripcioDe(g.transcripcio);
  return { versio: g.versio, paraules: paraulesCompatibles(g.paraules, t) ? g.paraules : null };
}

/** Ids de participant referenciats per un PATCH (per validar que són de la reunió). */
export function idsReferenciats(d: Pick<PatchTranscripcio, "correccions" | "parlants" | "segments">): string[] {
  const ids = new Set<string>();
  for (const c of d.correccions ?? []) {
    if (c.tipus === "PARLANT" || c.tipus === "ATRIBUCIO") {
      if (c.regidorId) ids.add(c.regidorId);
    } else if (c.tipus === "DIVIDIR") {
      if (c.regidorIdPrimer) ids.add(c.regidorIdPrimer);
      if (c.regidorIdSegon) ids.add(c.regidorIdSegon);
    }
  }
  for (const v of Object.values(d.parlants ?? {})) if (v) ids.add(v);
  for (const v of Object.values(d.segments ?? {})) if (v) ids.add(v);
  return Array.from(ids);
}

export interface ResultatCorreccio {
  versio: number;
  arxivat: boolean;
  correccions: number;
  perTipus: Record<string, number>;
  parlants: number;
  segments: number;
  avisos: CanviTranscripcio[];
}

/**
 * Aplica correccions i/o assignacions amb bloqueig optimista (`versio`).
 * 409 CONFLICT si la versió no coincideix; 400 si algun participant no és de
 * la reunió o alguna correcció és inaplicable. Arxiva la versió anterior
 * només per a canvis de text (TEXT/SUBSTITUIR/DIVIDIR), agrupant els retocs
 * del mateix usuari en 10 minuts (`forcarArxiu` ho evita: MCP).
 */
export async function corregirTranscripcio(
  reunioId: string,
  userId: string | null,
  d: PatchTranscripcio,
  opts: { forcarArxiu?: boolean } = {}
): Promise<ResultatCorreccio> {
  const g = await prisma.municipiReunioGravacio.findUnique({
    where: { reunioId },
    select: { id: true, versio: true, transcripcio: true, parlantsParticipants: true, segmentsParticipants: true, paraules: true },
  });
  const t = transcripcioDe(g?.transcripcio);
  if (!g || !t) throw new ReunioError("Aquesta reunió encara no té transcripció", 409, "SENSE_TRANSCRIPCIO");
  if (g.versio !== d.versio) throw new ReunioError("Algú altre ha modificat la transcripció: recarrega-la", 409, "CONFLICT");

  const ids = idsReferenciats(d);
  if (ids.length) {
    const valids = await prisma.municipiReunioParticipant.count({ where: { reunioId, id: { in: ids } } });
    if (valids !== ids.length) throw new ReunioError("Algun participant no és d'aquesta reunió", 400, "VALIDATION_ERROR");
  }

  const correccions = d.correccions ?? [];
  const pp = mapaDe(g.parlantsParticipants);
  const sp = mapaDe(g.segmentsParticipants);
  let estat = { transcripcio: t, parlantsRegidors: pp, segmentsRegidors: sp };
  let avisos: CanviTranscripcio[] = [];
  if (correccions.length) {
    avisos = previsualitzarCorreccions(estat, correccions).filter((c) => c.avis);
    try {
      estat = aplicarCorreccions(estat, correccions);
    } catch (err) {
      throw new ReunioError(err instanceof Error ? err.message : "Correcció no aplicable", 400, "VALIDATION_ERROR");
    }
  }
  for (const [k, v] of Object.entries(d.parlants ?? {})) {
    if (v) estat.parlantsRegidors[k] = v;
    else delete estat.parlantsRegidors[k];
  }
  const nSeg = estat.transcripcio.segments.length;
  for (const [k, v] of Object.entries(d.segments ?? {})) {
    if (Number(k) >= nSeg) throw new ReunioError(`El segment #${k} no existeix`, 400, "VALIDATION_ERROR");
    if (v === null) delete estat.segmentsRegidors[k];
    else estat.segmentsRegidors[k] = v;
  }

  const canviaText = correccions.some((c) => TIPUS_AMB_ARXIU.includes(c.tipus));
  const teDivisions = correccions.some((c) => c.tipus === "DIVIDIR");
  let arxivar = false;
  if (canviaText) {
    arxivar = true;
    if (!opts.forcarArxiu && userId) {
      const recent = await prisma.municipiReunioGravacioArxiu.findFirst({
        where: { gravacioId: g.id, autorId: userId, createdAt: { gt: new Date(Date.now() - AGRUPAR_ARXIU_MS) } },
        select: { id: true },
      });
      if (recent) arxivar = false;
    }
  }
  const paraulesActuals = paraulesCompatibles(g.paraules, t) ? g.paraules : null;
  const paraulesNoves = teDivisions ? ajustarParaulesDivisions(paraulesActuals, estat.transcripcio, correccions) : undefined;

  const versio = await prisma.$transaction(async (tx) => {
    const r = await tx.municipiReunioGravacio.updateMany({
      where: { id: g.id, versio: d.versio },
      data: {
        transcripcio: estat.transcripcio as unknown as Prisma.InputJsonValue,
        parlantsParticipants: estat.parlantsRegidors as Prisma.InputJsonValue,
        segmentsParticipants: estat.segmentsRegidors as Prisma.InputJsonValue,
        numSegments: estat.transcripcio.segments.length,
        ...(paraulesNoves !== undefined ? { paraules: paraulesNoves ? (paraulesNoves as unknown as Prisma.InputJsonValue) : Prisma.DbNull } : {}),
        versio: { increment: 1 },
      },
    });
    if (!r.count) throw new ReunioError("Algú altre ha modificat la transcripció: recarrega-la", 409, "CONFLICT");
    if (arxivar) {
      await tx.municipiReunioGravacioArxiu.create({
        data: {
          gravacioId: g.id,
          transcripcio: g.transcripcio as Prisma.InputJsonValue,
          parlantsParticipants: (g.parlantsParticipants ?? undefined) as Prisma.InputJsonValue | undefined,
          segmentsParticipants: (g.segmentsParticipants ?? undefined) as Prisma.InputJsonValue | undefined,
          versio: g.versio,
          motiu: d.motiu?.slice(0, 300) || "Correcció de la transcripció",
          autorId: userId,
        },
      });
    }
    return g.versio + 1;
  });

  const perTipus: Record<string, number> = {};
  for (const c of correccions) perTipus[c.tipus] = (perTipus[c.tipus] ?? 0) + 1;
  return {
    versio,
    arxivat: arxivar,
    correccions: correccions.length,
    perTipus,
    parlants: Object.keys(d.parlants ?? {}).length,
    segments: Object.keys(d.segments ?? {}).length,
    avisos,
  };
}

export interface VersioTranscripcio {
  id: string;
  versio: number;
  motiu: string | null;
  autorNom: string | null;
  createdAt: string;
  numSegments: number;
}

export async function llistarVersionsTranscripcio(reunioId: string): Promise<{ versioActual: number; versions: VersioTranscripcio[] }> {
  const g = await prisma.municipiReunioGravacio.findUnique({ where: { reunioId }, select: { id: true, versio: true } });
  if (!g) return { versioActual: 0, versions: [] };
  const arxius = await prisma.municipiReunioGravacioArxiu.findMany({
    where: { gravacioId: g.id },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, versio: true, motiu: true, autorId: true, createdAt: true, transcripcio: true },
  });
  const autorIds = [...new Set(arxius.map((a) => a.autorId).filter(Boolean) as string[])];
  const autors = new Map(
    (autorIds.length ? await prisma.user.findMany({ where: { id: { in: autorIds } }, select: { id: true, name: true, email: true } }) : []).map((u) => [u.id, u.name ?? u.email])
  );
  return {
    versioActual: g.versio,
    versions: arxius.map((a) => ({
      id: a.id,
      versio: a.versio,
      motiu: a.motiu,
      autorNom: a.autorId ? (autors.get(a.autorId) ?? null) : null,
      createdAt: a.createdAt.toISOString(),
      numSegments: transcripcioDe(a.transcripcio)?.segments.length ?? 0,
    })),
  };
}

/** Restaura una versió arxivada: arxiva l'estat actual i versio++. */
export async function restaurarVersioTranscripcio(reunioId: string, arxiuId: string, userId: string | null, versioEsperada?: number): Promise<{ versio: number }> {
  const g = await prisma.municipiReunioGravacio.findUnique({
    where: { reunioId },
    select: { id: true, estat: true, versio: true, transcripcio: true, parlantsParticipants: true, segmentsParticipants: true },
  });
  if (!g) throw new ReunioError("Versió no trobada", 404, "NOT_FOUND");
  const a = await prisma.municipiReunioGravacioArxiu.findFirst({ where: { id: arxiuId, gravacioId: g.id } });
  const t = transcripcioDe(a?.transcripcio);
  if (!a || !t) throw new ReunioError("Versió no trobada", 404, "NOT_FOUND");
  if (versioEsperada !== undefined && versioEsperada !== g.versio) throw new ReunioError("Algú altre ha modificat la transcripció: recarrega-la", 409, "CONFLICT");
  if (["PENDENT", "PREPARANT", "ENVIAT", "TRANSCRIVINT"].includes(g.estat)) throw new ReunioError("Hi ha una transcripció en curs", 409, "CONFLICT");

  return prisma.$transaction(async (tx) => {
    const r = await tx.municipiReunioGravacio.updateMany({
      where: { id: g.id, versio: g.versio },
      data: {
        transcripcio: a.transcripcio as Prisma.InputJsonValue,
        parlantsParticipants: (a.parlantsParticipants ?? Prisma.DbNull) as Prisma.InputJsonValue,
        segmentsParticipants: (a.segmentsParticipants ?? Prisma.DbNull) as Prisma.InputJsonValue,
        numSegments: t.segments.length,
        numParlants: new Set(t.segments.map((s) => s.speaker).filter(Boolean)).size || null,
        versio: { increment: 1 },
      },
    });
    if (!r.count) throw new ReunioError("Algú altre ha modificat la transcripció: recarrega-la", 409, "CONFLICT");
    if (g.transcripcio) {
      await tx.municipiReunioGravacioArxiu.create({
        data: {
          gravacioId: g.id,
          transcripcio: g.transcripcio as Prisma.InputJsonValue,
          parlantsParticipants: (g.parlantsParticipants ?? undefined) as Prisma.InputJsonValue | undefined,
          segmentsParticipants: (g.segmentsParticipants ?? undefined) as Prisma.InputJsonValue | undefined,
          versio: g.versio,
          motiu: `Abans de restaurar la versió ${a.versio}`,
          autorId: userId,
        },
      });
    }
    return { versio: g.versio + 1 };
  });
}

/** Exportació TXT/SRT amb els noms dels participants (assignació per segment > per veu). */
export async function exportarTranscripcio(reunioId: string, format: "txt" | "srt"): Promise<{ text: string; segments: number } | null> {
  const [g, participants] = await Promise.all([
    prisma.municipiReunioGravacio.findUnique({ where: { reunioId }, select: { transcripcio: true, parlantsParticipants: true, segmentsParticipants: true } }),
    prisma.municipiReunioParticipant.findMany({ where: { reunioId }, select: { id: true, nom: true } }),
  ]);
  const t = transcripcioDe(g?.transcripcio);
  if (!g || !t) return null;
  const r = resoldreParlantsExport(t, mapaDe(g.parlantsParticipants), mapaDe(g.segmentsParticipants), new Map(participants.map((p) => [p.id, p.nom])));
  const text = format === "srt" ? transcripcioASrt(r.transcripcio, r.parlants) : transcripcioATxt(r.transcripcio, r.parlants);
  return { text, segments: t.segments.length };
}
