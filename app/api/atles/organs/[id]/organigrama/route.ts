import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { auditAtles, foraAbast, guarda, noTrobat, potEditarAmbit } from "@/lib/atles-api";
import { ErrorVincle, organigramaDeOrgan } from "@/lib/atles-organigrama-servei";
import type { AtlesOrganigramaResposta } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * POST /api/atles/organs/[id]/organigrama — crea (o sincronitza) l'organigrama VINCULAT
 * de l'òrgan al mòdul Organigrama (lib/atles-organigrama-servei.ts): noms i càrrecs
 * vigents, mai contactes; en sincronitzar es conserven els nodes afegits a mà i l'estat
 * anterior queda a l'historial de versions. Requereix també el permís d'edició
 * d'organigrames.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.organs", "EDIT");
  if (!g.ok) return g.response;
  const permOrg = await checkPermission("organigrama", "EDIT");
  if (!permOrg.ok) return permOrg.response;
  const o = await prisma.atlesOrgan.findUnique({ where: { id: params.id }, select: { id: true, ambitId: true, organigramaId: true } });
  if (!o) return noTrobat("Òrgan");
  if (!potEditarAmbit(g.ctx, o.ambitId)) return foraAbast();
  try {
    const r = await organigramaDeOrgan(o, g.ctx.userId, g.ctx.abast);
    await auditAtles(g.ctx, "ATLES_ORGANIGRAMA_GENERATE", "AtlesOrgan", o.id, { organigramaId: r.organigramaId, actualitzat: r.actualitzat });
    return NextResponse.json({ organigramaId: r.organigramaId, actualitzat: r.actualitzat } satisfies AtlesOrganigramaResposta);
  } catch (e) {
    if (e instanceof ErrorVincle) return errorResponse(e.message, e.code, e.status);
    throw e;
  }
}
