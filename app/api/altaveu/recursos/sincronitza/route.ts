import fs from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { requireRecurs } from "@/lib/altaveu/acces";
import type { SincronitzaResponse } from "@/lib/altaveu/api";
import { offsetRecurs, sincronitzaOnes } from "@/lib/altaveu/preparacio/sincronia";

export const dynamic = "force-dynamic";

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const schema = z.object({
  referenciaId: id,
  recursIds: z.array(id).min(1).max(5),
  maxDesplacament: z.number().finite().min(1).max(4 * 3600).optional(),
});

type Ona = { hz: number; pics: number[] };

async function llegeixOna(recursId: string): Promise<{ ona: Ona; fitxerOffset: number } | null> {
  const r = await prisma.videoRecurs.findUnique({ where: { id: recursId }, select: { onaPath: true, fitxerOffset: true, estat: true } });
  if (!r?.onaPath) return null;
  try {
    const d = JSON.parse(await fs.readFile(resolvePhysicalPath(r.onaPath), "utf8")) as Ona;
    if (!d || !Array.isArray(d.pics) || !(d.hz > 0)) return null;
    return { ona: d, fitxerOffset: r.fitxerOffset ?? 0 };
  } catch {
    return null;
  }
}

/**
 * POST /api/altaveu/recursos/sincronitza[?projecte=] — D4: desfasament de cada
 * recurs respecte de la referència per correlació de l'àudio (ona, CPU).
 * `offset`: tRef = tRecurs + offset (temps dels recursos).
 */
export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const { referenciaId, recursIds, maxDesplacament } = parsed.data;
  const projecteId = req.nextUrl.searchParams.get("projecte");
  for (const rid of [referenciaId, ...recursIds]) {
    const g = await requireRecurs(rid, "VIEW", { projecteId });
    if (!g.ok) return g.response;
  }
  const ref = await llegeixOna(referenciaId);
  if (!ref) return errorResponse("La referència encara no té l'ona preparada", "NOT_READY", 409);
  const resultats: SincronitzaResponse["resultats"] = [];
  for (const rid of recursIds) {
    if (rid === referenciaId) {
      resultats.push({ recursId: rid, offset: 0, confianca: 1 });
      continue;
    }
    const x = await llegeixOna(rid);
    const r = x ? sincronitzaOnes(ref.ona, x.ona, { maxDesplacament }) : null;
    resultats.push(r && x ? { recursId: rid, offset: offsetRecurs(r.desfasament, ref.fitxerOffset, x.fitxerOffset), confianca: r.confianca } : { recursId: rid, offset: 0, confianca: 0 });
  }
  return NextResponse.json({ resultats } satisfies SincronitzaResponse);
}
