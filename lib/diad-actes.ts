/**
 * Dia D — DTO i operacions d'actes d'escrutini (NOMÉS servidor).
 */

import type { DiaDActa, DiaDEleccio, DiaDMesa, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { codiMesa } from "./diad-core";
import { candidaturaDTO, candidaturesDeMesa, iso, mesaDTO, recompteDTO } from "./diad";
import { DIAD_RUTES, type ActaDetall, type ActaResum, type DiscrepanciesActa, type FitxerMeta, type ValidacioActa, type ValorsExtretsIA } from "./diad-contracte";

export const includeActa = {
  mesa: { include: { colegi: { select: { nom: true, municipiNom: true } } } },
  _count: { select: { fitxers: true } },
} satisfies Prisma.DiaDActaInclude;

type ActaAmb = DiaDActa & { mesa: DiaDMesa & { colegi: { nom: string; municipiNom: string | null } | null }; _count: { fitxers: number } };

export function validacionsDe(a: Pick<DiaDActa, "validacions">): ValidacioActa[] {
  return Array.isArray(a.validacions) ? (a.validacions as unknown as ValidacioActa[]) : [];
}

export function nombreProblemes(d: DiscrepanciesActa | null): number {
  if (!d) return 0;
  return (d.validacio?.errors?.length ?? 0) + (d.comparacions ?? []).reduce((n, c) => n + c.problemes.length, 0);
}

export function actaResum(a: ActaAmb): ActaResum {
  return {
    id: a.id,
    mesaId: a.mesaId,
    mesaCodi: codiMesa(a.mesa),
    municipiIne: a.mesa.municipiIne,
    colegiNom: a.mesa.colegi?.nom ?? null,
    estat: a.estat,
    iaProveidor: a.iaProveidor,
    iaModel: a.iaModel,
    iaError: a.iaError,
    fitxers: a._count.fitxers,
    problemes: nombreProblemes(a.discrepancies as DiscrepanciesActa | null),
    validacions: validacionsDe(a).length,
    validadaAt: iso(a.validadaAt),
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
}

export async function actaDetall(a: ActaAmb, eleccio: DiaDEleccio, rutaFitxer: (fid: string) => string = (fid) => DIAD_RUTES.fitxer(eleccio.id, fid)): Promise<ActaDetall> {
  const [fitxers, recomptes, candidatures] = await Promise.all([
    prisma.diaDFitxer.findMany({ where: { actaId: a.id }, orderBy: { createdAt: "asc" } }),
    prisma.diaDRecompte.findMany({ where: { mesaId: a.mesaId }, include: { linies: { include: { candidatura: { select: { sigles: true } } } } } }),
    prisma.diaDCandidatura.findMany({ where: { eleccioId: eleccio.id } }),
  ]);
  const disc = (a.discrepancies as DiscrepanciesActa | null) ?? null;
  const fitxersDetall: FitxerMeta[] = fitxers.map((f) => ({
    id: f.id,
    mimeType: f.mimeType,
    mida: f.mida,
    sha256: f.sha256,
    sha256Original: f.sha256Original,
    tipusDocument: f.tipusDocument,
    capturatAt: iso(f.capturatAt),
    createdAt: f.createdAt.toISOString(),
    url: rutaFitxer(f.id),
  }));
  const requereixDoble = !!disc && (disc.validacio.errors.length > 0 || disc.comparacions.some((c) => c.problemes.some((p) => p.gravetat === "S1" || p.gravetat === "S2")));
  return {
    ...actaResum(a),
    mesa: mesaDTO(a.mesa),
    candidatures: candidaturesDeMesa(candidatures, a.mesa.municipiIne).map(candidaturaDTO),
    valorsExtrets: (a.valorsExtrets as ValorsExtretsIA | null) ?? null,
    discrepancies: disc,
    validacionsDetall: validacionsDe(a),
    fitxersDetall,
    recomptes: recomptes.map(recompteDTO),
    requereixDobleValidacio: requereixDoble,
  };
}
