/**
 * Altaveu v3 · G3 — revisió pública d'UNA exportació (NOMÉS servidor).
 *
 * Garanties (contracte v3 §2.3):
 *  - el token es compara pel seu sha256 (`tokenHash`), a cada petició;
 *  - `revocatAt` i `caducaAt` es comproven a cada petició (també a cada rang del vídeo);
 *  - només se serveix l'exportació de l'enllaç (FINAL i completada): ni
 *    l'edició, ni els recursos, ni altres exportacions o projectes, ni cap dada
 *    del municipi; els comentaris visibles són els fets amb aquest mateix enllaç
 *    i les respostes de l'equip a aquests fils (signades com «Equip»).
 */

import type { FormatClip } from "../base";
import { esFormat } from "../base";
import { prisma } from "../../prisma";
import type { RevisioPublica } from "../api-v3";
import { enllacVigent, TOKEN_REVISIO_RE } from "./regles";
import { hashTokenRevisio } from "./servidor";
import { esManifest, resumPublic, type ResumProcedenciaPublica } from "../render/procedencia";

export interface EnllacResolt {
  id: string;
  nom: string | null;
  caducaAt: Date;
  permetComentaris: boolean;
  projecteId: string;
  export: { id: string; format: string; durada: number | null; path: string; posterPath: string | null; procedencia: unknown };
  titol: string;
  espaiMunicipalId: string | null;
}

/** Resol un token vigent (o null: inexistent, revocat, caducat o exportació no disponible). */
export async function resolEnllac(token: string): Promise<EnllacResolt | null> {
  if (!TOKEN_REVISIO_RE.test(token)) return null;
  const e = await prisma.videoEnllacRevisio.findUnique({
    where: { tokenHash: hashTokenRevisio(token) },
    select: {
      id: true,
      nom: true,
      caducaAt: true,
      revocatAt: true,
      permetComentaris: true,
      projecteId: true,
      export: { select: { id: true, projecteId: true, format: true, durada: true, path: true, posterPath: true, estat: true, tipus: true, procedencia: true, projecte: { select: { titol: true, espaiMunicipalId: true } } } },
    },
  });
  if (!e || !enllacVigent(e)) return null;
  const x = e.export;
  if (!x || x.projecteId !== e.projecteId || x.estat !== "COMPLETAT" || x.tipus !== "FINAL" || !x.path) return null;
  return {
    id: e.id,
    nom: e.nom,
    caducaAt: e.caducaAt,
    permetComentaris: e.permetComentaris,
    projecteId: e.projecteId,
    export: { id: x.id, format: x.format, durada: x.durada, path: x.path, posterPath: x.posterPath, procedencia: x.procedencia },
    titol: x.projecte.titol,
    espaiMunicipalId: x.projecte.espaiMunicipalId,
  };
}

export type RevisioPublicaAmbProcedencia = RevisioPublica & { procedencia: ResumProcedenciaPublica | null };

/** Comentaris visibles amb l'enllaç: els seus i les respostes a aquests fils. */
export async function comentarisPublics(enllac: EnllacResolt): Promise<RevisioPublica["comentaris"]> {
  const propis = await prisma.videoComentari.findMany({
    where: { projecteId: enllac.projecteId, exportId: enllac.export.id, enllacId: enllac.id },
    select: { id: true, nomExtern: true, t: true, tFi: true, text: true, createdAt: true, pareId: true },
    orderBy: { createdAt: "asc" },
    take: 500,
  });
  const arrels = propis.filter((c) => !c.pareId).map((c) => c.id);
  const respostes = arrels.length
    ? await prisma.videoComentari.findMany({
        where: { projecteId: enllac.projecteId, pareId: { in: arrels }, enllacId: null },
        select: { id: true, t: true, tFi: true, text: true, createdAt: true, pareId: true },
        orderBy: { createdAt: "asc" },
        take: 500,
      })
    : [];
  return [
    ...propis.map((c) => ({ id: c.id, nom: c.nomExtern ?? "Revisor", t: c.t, tFi: c.tFi, text: c.text, createdAt: c.createdAt.toISOString(), pareId: c.pareId })),
    ...respostes.map((c) => ({ id: c.id, nom: "Equip", t: c.t, tFi: c.tFi, text: c.text, createdAt: c.createdAt.toISOString(), pareId: c.pareId })),
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function revisioPublica(token: string, enllac: EnllacResolt): Promise<RevisioPublicaAmbProcedencia> {
  const base = `/api/public/altaveu/revisio/${token}`;
  const format: FormatClip = esFormat(enllac.export.format) ? enllac.export.format : "9:16";
  return {
    titol: enllac.titol || "Vídeo",
    format,
    durada: enllac.export.durada,
    videoUrl: `${base}/video`,
    posterUrl: enllac.export.posterPath ? `${base}/poster` : null,
    caducaAt: enllac.caducaAt.toISOString(),
    permetComentaris: enllac.permetComentaris,
    comentaris: await comentarisPublics(enllac),
    procedencia: esManifest(enllac.export.procedencia) ? resumPublic(enllac.export.procedencia) : null,
  };
}

/** Capçaleres de totes les respostes públiques: res a la memòria cau compartida, cap indexació. */
export const CAPCALERES_PUBLIQUES = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" } as const;
