import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── GET /api/xarxes-socials/comptes/[id] ────────────────────────────────────
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { id } = await params;

  const compte = await prisma.compteSocial.findUnique({
    where: { id },
    include: { _count: { select: { posts: true } } },
  });

  if (!compte) return errorResponse("Compte no trobat", "NOT_FOUND", 404);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "XARXES_SOCIALS_COMPTE_VIEW",
    resource: "CompteSocial",
    resourceId: id,
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json(compte);
}

// ─── DELETE /api/xarxes-socials/comptes/[id] — desactivar (admin) ─────────────
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const { id } = await params;

  const compte = await prisma.compteSocial.findUnique({ where: { id } });
  if (!compte) return errorResponse("Compte no trobat", "NOT_FOUND", 404);

  await prisma.compteSocial.update({
    where: { id },
    data: { actiu: false },
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "XARXES_SOCIALS_COMPTE_DELETE",
    resource: "CompteSocial",
    resourceId: id,
    details: { nom: compte.nom, plataforma: compte.plataforma, handle: compte.handle },
    outcome: "SUCCESS",
    severity: "WARN",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true });
}
