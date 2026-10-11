/**
 * Altaveu v3 · P1 (A6) — cerca per paraula dita a tots els mitjans
 * accessibles amb transcripció (`VideoRecurs.transcripcio`). NOMÉS servidor.
 *
 * Accés: només recursos visibles per l'usuari (`filtreRecursosVisibles`; sense `plens`, cap ple: `filtreTranscripcionsVisibles`) i,
 * si es cerca des d'un projecte, del mateix àmbit (mateix espai municipal o
 * sense espai), perquè el resultat es pugui inserir sense trencar l'àmbit.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "../../prisma";
import { filtreRecursosVisibles, filtreTranscripcionsVisibles, type ContextAltaveu } from "../acces";
import type { SegmentContext } from "../base";
import type { CercaParaulaResponse, CercaParaulaResultat } from "../api";
import { cercaEnSegments, patroPrefiltre, termesConsulta } from "./cerca";

export { patroPrefiltre };

export interface OpcionsCerca {
  /** àmbit del projecte des d'on es cerca (undefined = qualsevol àmbit visible) */
  espaiMunicipalId?: string | null;
  limit?: number;
}

export async function cercaParaula(ctx: ContextAltaveu, q: string, op: OpcionsCerca = {}): Promise<CercaParaulaResponse> {
  const termes = termesConsulta(q);
  if (!termes.length || termes.join("").length < 2) return { resultats: [], total: 0 };
  const limit = Math.min(200, Math.max(1, op.limit ?? 60));
  const where: Prisma.VideoRecursWhereInput = {
    AND: [
      filtreRecursosVisibles(ctx),
      // Seguretat (S12): sense `plens` a l'espai, cap transcripció dels seus plens
      filtreTranscripcionsVisibles(ctx),
      { transcripcio: { not: Prisma.DbNull } },
      { estat: { not: "ARXIVAT" } },
      ...(op.espaiMunicipalId !== undefined ? [{ OR: [{ espaiMunicipalId: null }, ...(op.espaiMunicipalId ? [{ espaiMunicipalId: op.espaiMunicipalId }] : [])] }] : []),
    ],
  };
  const candidats = await prisma.videoRecurs.findMany({ where, select: { id: true }, orderBy: [{ usatAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }], take: 400 });
  if (!candidats.length) return { resultats: [], total: 0 };
  const ids = candidats.map((c) => c.id);
  const llarg = termes.reduce((a, b) => (b.length > a.length ? b : a), "");
  const filtrats = await prisma.$queryRaw<Array<{ id: string }>>`SELECT id FROM "VideoRecurs" WHERE id = ANY(${ids}) AND transcripcio::text ~* ${patroPrefiltre(llarg)} LIMIT 60`;
  if (!filtrats.length) return { resultats: [], total: 0 };
  const ordre = new Map(ids.map((id, i) => [id, i]));
  const files = await prisma.videoRecurs.findMany({ where: { id: { in: filtrats.map((f) => f.id) } }, select: { id: true, nom: true, transcripcio: true } });
  files.sort((a, b) => (ordre.get(a.id) ?? 0) - (ordre.get(b.id) ?? 0));
  const resultats: CercaParaulaResultat[] = [];
  let total = 0;
  for (const r of files) {
    const segments = segmentsDe(r.transcripcio);
    if (!segments.length) continue;
    const trobats = cercaEnSegments(segments, q, 200);
    total += trobats.length;
    for (const t of trobats) {
      if (resultats.length >= limit) break;
      resultats.push({ recursId: r.id, recursTitol: r.nom, inici: t.inici, fi: t.fi, context: t.context, parlant: t.parlant });
    }
  }
  return { resultats, total };
}

function segmentsDe(raw: unknown): SegmentContext[] {
  const segs = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as { segments?: unknown }).segments) ? (raw as { segments: unknown[] }).segments : [];
  return segs.filter((s): s is SegmentContext => !!s && typeof s === "object" && typeof (s as SegmentContext).start === "number" && typeof (s as SegmentContext).end === "number" && typeof (s as SegmentContext).text === "string");
}
