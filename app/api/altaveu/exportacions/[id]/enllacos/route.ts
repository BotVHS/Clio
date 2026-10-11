import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { enllacRevisioInputSchema } from "@/lib/altaveu/api-v3";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { requireExport } from "@/lib/altaveu/render/exportacions";
import { SELECT_ENLLAC, enllacResum, hashTokenRevisio, nouTokenRevisio } from "@/lib/altaveu/colaboracio/servidor";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/** GET /api/altaveu/exportacions/[id]/enllacos — enllaços de revisió d'aquesta exportació (editors del projecte). */
export async function GET(_req: NextRequest, { params }: Params) {
  const r = await requireExport(params.id, "EDIT");
  if (!r.ok) return r.response;
  const rows = await prisma.videoEnllacRevisio.findMany({ where: { exportId: r.exp.id }, select: SELECT_ENLLAC, orderBy: { createdAt: "desc" }, take: 50 });
  return NextResponse.json({ enllacos: rows.map((e) => enllacResum(e)) });
}

/**
 * POST /api/altaveu/exportacions/[id]/enllacos { nom?, dies, permetComentaris } —
 * enllaç públic de revisió NOMÉS d'aquesta exportació (FINAL i completada). El
 * token en clar es retorna una sola vegada (a la BD només hi ha el sha256).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireExport(params.id, "EDIT");
  if (!r.ok) return r.response;
  const e = r.exp;
  if (e.tipus !== "FINAL" || e.estat !== "COMPLETAT" || !e.path) return errorResponse("Només es poden compartir exportacions acabades", "CONFLICT", 409);
  const parsed = enllacRevisioInputSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const actius = await prisma.videoEnllacRevisio.count({ where: { exportId: e.id, revocatAt: null, caducaAt: { gt: new Date() } } });
  if (actius >= 20) return errorResponse("Aquesta exportació ja té massa enllaços actius: revoca'n algun", "RATE_LIMITED", 429);
  const token = nouTokenRevisio();
  const row = await prisma.videoEnllacRevisio.create({
    data: {
      exportId: e.id,
      projecteId: e.projecteId,
      tokenHash: hashTokenRevisio(token),
      nom: d.nom?.trim() || null,
      creatPerId: r.ctx.userId,
      caducaAt: new Date(Date.now() + d.dies * 86_400_000),
      permetComentaris: d.permetComentaris,
    },
    select: SELECT_ENLLAC,
  });
  await audit(
    auditAltaveuParams(r.session, req, {
      action: "ALTAVEU_ENLLAC_REVISIO_CREATE",
      resource: "VideoEnllacRevisio",
      resourceId: row.id,
      espaiId: r.projecte.espaiMunicipalId,
      details: { exportId: e.id, projecteId: e.projecteId, dies: d.dies, comentaris: d.permetComentaris },
    }),
  );
  return NextResponse.json({ enllac: enllacResum(row, `/share/altaveu/${token}`) }, { status: 201 });
}
