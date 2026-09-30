import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";
import { carregaTasca } from "@/lib/municipi-tauler-db";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

/** DELETE — cadascú esborra els seus comentaris; qui gestiona sprints, qualsevol. */
export async function DELETE(req: NextRequest, { params }: { params: { slug: string; id: string; comentariId: string } }) {
  const perm = await requireMunicipiApi(params.slug, "tauler", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const c = await prisma.municipiTascaComentari.findFirst({
    where: { id: params.comentariId, tascaId: params.id, tasca: { espaiId } },
    select: { id: true, autorId: true },
  });
  if (!c) return errorResponse("Comentari no trobat", "NOT_FOUND", 404);
  if (c.autorId !== perm.session.user.id && !canMunicipi(perm.access, "tauler.sprints", "EDIT")) {
    return errorResponse("Només pots esborrar els teus comentaris", "FORBIDDEN", 403);
  }
  await prisma.municipiTascaComentari.delete({ where: { id: c.id } });
  // Moderació: esborrar el comentari d'una altra persona queda registrat
  if (c.autorId !== perm.session.user.id) {
    await audit({
      userId: perm.session.user.id, userEmail: perm.session.user.email,
      action: "MUNICIPI_COMENTARI_MODERAT", resource: "MunicipiTasca", resourceId: params.id,
      details: { espaiId, comentariId: c.id, autorId: c.autorId },
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
  }
  return NextResponse.json(await carregaTasca(espaiId, params.id, canMunicipi(perm.access, "decrets", "VIEW")));
}
