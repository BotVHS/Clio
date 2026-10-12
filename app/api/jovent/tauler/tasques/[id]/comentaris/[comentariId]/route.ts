import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { auditJovent, potJovent, requireJoventTaulerApi } from "@/lib/jovent-tauler-access";
import { carregaTasca } from "@/lib/jovent-tauler-db";

/** DELETE — cadascú esborra els seus comentaris; qui gestiona sprints, qualsevol. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string; comentariId: string } }) {
  const perm = await requireJoventTaulerApi("comentar");
  if (!perm.ok) return perm.response;

  const c = await prisma.joventTascaComentari.findFirst({
    where: { id: params.comentariId, tascaId: params.id },
    select: { id: true, autorId: true },
  });
  if (!c) return errorResponse("Comentari no trobat", "NOT_FOUND", 404);
  if (c.autorId !== perm.session.user.id && !potJovent(perm.permisos, "moderar")) {
    return errorResponse("Només pots esborrar els teus comentaris", "FORBIDDEN", 403);
  }
  await prisma.joventTascaComentari.delete({ where: { id: c.id } });
  // Moderació: esborrar el comentari d'una altra persona queda registrat
  if (c.autorId !== perm.session.user.id) {
    await auditJovent(perm, req, {
      action: "JOVENT_COMENTARI_MODERAT", resource: "JoventTasca", resourceId: params.id,
      details: { comentariId: c.id, autorId: c.autorId },
    });
  }
  return NextResponse.json(await carregaTasca(params.id));
}
