import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";

// ─── DELETE /api/organigrama/[id]/comments/[commentId] ─────────────────────────
// Només l'autor del comentari o algú amb permís d'eliminar el pot esborrar.
export async function DELETE(_req: NextRequest, { params }: { params: { id: string; commentId: string } }) {
  const perm = await checkPermission("organigrama", "VIEW");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;

  const comment = await prisma.organigramaComentari.findFirst({
    where: { id: params.commentId, organigramaId: params.id },
    select: { autorId: true },
  });
  if (!comment) return errorResponse("Comentari no trobat", "NOT_FOUND", 404);

  if (comment.autorId !== user.id) {
    const perm2 = await checkPermission("organigrama.eliminar", "EDIT");
    if (!perm2.ok) return errorResponse("Només l'autor pot eliminar aquest comentari", "FORBIDDEN", 403);
  }

  await prisma.organigramaComentari.delete({ where: { id: params.commentId } });
  return NextResponse.json({ ok: true });
}
