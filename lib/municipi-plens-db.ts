/**
 * Plens municipals — serialització per a l'API. NOMÉS servidor.
 */

import type { MunicipiPle, Prisma } from "@prisma/client";
import { enllacAudio } from "./municipi-plens-pipeline";
import { esPleYoutube, type PleDetall, type PleDocument, type PleEstat, type PleFontVideo, type PleResum, type PleTranscripcio, type TipusDocument } from "./municipi-plens";
import { mapaDe } from "./municipi-grups";

export const PLE_RESUM_SELECT = {
  id: true,
  font: true,
  youtubeUrl: true,
  youtubeId: true,
  titol: true,
  canal: true,
  dataPle: true,
  periodeAny: true,
  periodeMes: true,
  descripcio: true,
  ordreDia: true,
  duradaSegons: true,
  miniatura: true,
  estat: true,
  progres: true,
  fase: true,
  error: true,
  loteId: true,
  numParlants: true,
  numSegments: true,
  iniciatAt: true,
  completatAt: true,
  createdAt: true,
  autor: { select: { id: true, name: true } },
  documents: { select: { tipus: true } },
  videoEstat: true,
  videoProgres: true,
  videoMida: true,
  videoError: true,
  driveNodeId: true,
} satisfies Prisma.MunicipiPleSelect;

type PleResumRow = Prisma.MunicipiPleGetPayload<{ select: typeof PLE_RESUM_SELECT }>;

export function serialitzarResum(p: PleResumRow): PleResum {
  return {
    id: p.id,
    font: (esPleYoutube(p) ? "YOUTUBE" : "DIRECTE") as PleFontVideo,
    youtubeUrl: p.youtubeUrl,
    youtubeId: p.youtubeId,
    titol: p.titol,
    canal: p.canal,
    dataPle: p.dataPle?.toISOString() ?? null,
    periodeAny: p.periodeAny,
    periodeMes: p.periodeMes,
    descripcio: p.descripcio,
    ordreDia: p.ordreDia,
    duradaSegons: p.duradaSegons,
    miniatura: p.miniatura ?? (esPleYoutube(p) ? `https://i.ytimg.com/vi/${p.youtubeId}/mqdefault.jpg` : null),
    estat: p.estat as PleEstat,
    progres: p.progres,
    fase: p.fase,
    error: p.error,
    loteId: p.loteId,
    numParlants: p.numParlants,
    numSegments: p.numSegments,
    iniciatAt: p.iniciatAt?.toISOString() ?? null,
    completatAt: p.completatAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
    autor: p.autor,
    numDocuments: p.documents.length,
    teActa: p.documents.some((d) => d.tipus === "ACTA"),
    video: {
      estat: p.videoEstat,
      progres: p.videoProgres,
      midaBytes: p.videoMida != null ? Number(p.videoMida) : null,
      error: p.videoError,
      driveNodeId: p.videoEstat === "COMPLETAT" ? p.driveNodeId : null,
    },
  };
}

export function serialitzarDetall(
  p: MunicipiPle & {
    autor: { id: string; name: string } | null;
    documents: DocumentRow[];
    _count?: { arxiu: number; propostesIA?: number };
  },
  potEditar: boolean
): PleDetall {
  const vigent = !!(p.audioToken && p.audioTokenExpira && p.audioTokenExpira > new Date() && p.audioPath);
  const parlants =
    p.parlants && typeof p.parlants === "object" && !Array.isArray(p.parlants)
      ? Object.fromEntries(Object.entries(p.parlants as Record<string, unknown>).filter(([, v]) => typeof v === "string")) as Record<string, string>
      : {};
  return {
    ...serialitzarResum(p),
    versionsArxivades: p._count?.arxiu ?? 0,
    transcripcio: (p.transcripcio as unknown as PleTranscripcio | null) ?? null,
    parlants,
    parlantsRegidors: mapaDe(p.parlantsRegidors),
    segmentsRegidors: mapaDe(p.segmentsRegidors),
    analisi: p.analisi ?? null,
    analisiAt: p.analisiAt?.toISOString() ?? null,
    propostesPendents: p._count?.propostesIA ?? 0,
    documents: p.documents.map((d) => serialitzarDocument(d)),
    audio: {
      disponible: !!p.audioPath,
      format: p.audioFormat,
      midaBytes: p.audioMida,
      enllac: potEditar && vigent ? enllacAudio(p.audioToken!) : null,
      expira: potEditar && vigent ? p.audioTokenExpira!.toISOString() : null,
    },
  };
}

export const DOCUMENT_SELECT = {
  id: true,
  pleId: true,
  tipus: true,
  nom: true,
  mimeType: true,
  mida: true,
  caracters: true,
  pagines: true,
  createdAt: true,
} satisfies Prisma.MunicipiPleDocumentSelect;

type DocumentRow = Prisma.MunicipiPleDocumentGetPayload<{ select: typeof DOCUMENT_SELECT }>;

export function serialitzarDocument(d: DocumentRow): PleDocument {
  return {
    id: d.id,
    tipus: d.tipus as TipusDocument,
    nom: d.nom,
    mimeType: d.mimeType,
    mida: d.mida,
    caracters: d.caracters,
    pagines: d.pagines,
    createdAt: d.createdAt.toISOString(),
  };
}

/** Include per al detall d'un ple (autor + nombre de versions arxivades). */
export const PLE_DETALL_INCLUDE = {
  autor: { select: { id: true, name: true } },
  _count: { select: { arxiu: true, propostesIA: { where: { estat: "PENDENT" } } } },
  documents: { select: DOCUMENT_SELECT, orderBy: { createdAt: "asc" } },
} satisfies Prisma.MunicipiPleInclude;
