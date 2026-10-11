import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { requireProjecte } from "@/lib/altaveu/acces";
import { auditAltaveuParams, sincronitzaRecursos } from "@/lib/altaveu/db";
import { recursosDe } from "@/lib/altaveu/edicio";
import { duradaProjecte } from "@/lib/altaveu/temps";
import { reobreSiAprovat } from "@/lib/altaveu/colaboracio/exportacio";
import { creaVersio, detallVersio } from "@/lib/altaveu/versions";

export const dynamic = "force-dynamic";

type Params = { params: { id: string; vid: string } };

const schema = z.object({ revisio: z.number().int().min(0) });

/**
 * POST /api/altaveu/projectes/[id]/versions/[vid]/restaura (F3) — torna a la
 * versió: abans desa l'estat actual com a versió automàtica i incrementa la
 * revisió (els clients oberts veuran un conflicte i podran recarregar).
 * L'editor normalment restaura en local (es pot desfer) i desa; aquesta ruta és
 * per a la llista de projectes i els clients sense l'editor obert.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Cal la revisió actual", "VALIDATION_ERROR", 400);
  const v = await detallVersio(params.id, params.vid);
  if (!v) return errorResponse("Versió no trobada", "NOT_FOUND", 404);
  await creaVersio(params.id, r.ctx.userId, { automatica: true });
  // Com a PATCH /projectes/[id]: VideoProjecteRecurs segons l'edició restaurada (si no, els
  // mitjans que només hi havia a la versió no es veuen a l'editor ni s'hi accedeix pel projecte),
  // format i durada, i un projecte APROVAT torna a ESBORRANY amb el registre d'aprovació (G2)
  const ids = recursosDe(v.edicio);
  const existents = ids.length ? (await prisma.videoRecurs.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((x) => x.id) : [];
  const ok = await prisma.$transaction(async (tx) => {
    const res = await tx.videoProjecte.updateMany({
      where: { id: params.id, revisio: parsed.data.revisio },
      data: { edicio: v.edicio as unknown as Prisma.InputJsonValue, revisio: { increment: 1 }, formatPrincipal: v.edicio.formatPrincipal, duradaSegons: duradaProjecte(v.edicio), editorId: r.ctx.userId, editatAt: new Date() },
    });
    if (!res.count) return false;
    await sincronitzaRecursos(tx, params.id, existents);
    await reobreSiAprovat(tx, params.id, r.ctx.userId, parsed.data.revisio + 1, true);
    return true;
  });
  if (!ok) return errorResponse("L'edició ha canviat mentrestant", "CONFLICT", 409);
  const p = await prisma.videoProjecte.findUnique({ where: { id: params.id }, select: { revisio: true, espaiMunicipalId: true } });
  await audit(auditAltaveuParams(r.session, req, { action: "ALTAVEU_PROJECTE_UPDATE", resource: "VideoProjecte", resourceId: params.id, espaiId: p?.espaiMunicipalId ?? null, details: { restaura: params.vid, revisio: v.revisio } }));
  return NextResponse.json({ revisio: p?.revisio ?? parsed.data.revisio + 1, edicio: v.edicio });
}
