// GET /api/drive/nodes/[id]/share — obté l'estat de compartició
// POST /api/drive/nodes/[id]/share — afegeix/modifica compartició
// DELETE /api/drive/nodes/[id]/share — elimina compartició
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";

async function canManage(userId: string, role: string, nodeId: string) {
  if (role === "ADMIN") return true;
  const node = await prisma.driveNode.findUnique({ where: { id: nodeId }, select: { ownerId: true } });
  return node?.ownerId === userId;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  const { id } = await params;
  if (!await canManage(session.user.id, session.user.role, id)) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  const [node, shares] = await Promise.all([
    prisma.driveNode.findUnique({ where: { id }, select: { esCompartit: true } }),
    prisma.driveShare.findMany({
      where: { nodeId: id },
      // SEC-002: Don't expose token field (sensitive data)
      select: {
        id: true,
        tipus: true,
        userId: true,
        expiresAt: true,
        createdAt: true,
        user: { select: { id: true, name: true, email: true } },
      },
    }),
  ]);

  return Response.json({ esCompartit: node?.esCompartit, shares });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  const { id } = await params;
  if (!await canManage(session.user.id, session.user.role, id)) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const { tipus, userId, esCompartit, expiresAt } = body as { tipus?: string; userId?: string; esCompartit?: boolean; expiresAt?: string };

  // Canviar Espai Comú
  if (typeof esCompartit === "boolean") {
    await prisma.driveNode.update({ where: { id }, data: { esCompartit } });
    return Response.json({ success: true, esCompartit });
  }

  if (!tipus || !["PUBLIC", "USER"].includes(tipus)) {
    return errorResponse("Tipus invàlid", "VALIDATION_ERROR", 400);
  }

  if (tipus === "USER" && !userId) {
    return errorResponse("Cal indicar userId", "VALIDATION_ERROR", 400);
  }

  if (tipus === "USER" && userId) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) return errorResponse("Usuari no trobat", "NOT_FOUND", 404);

    const share = await prisma.driveShare.upsert({
      where: { nodeId_userId: { nodeId: id, userId } },
      update: {},
      create: { nodeId: id, tipus: "USER", userId },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    return Response.json(share, { status: 201 });
  }

  // PUBLIC share
  const expiresAtDate = expiresAt ? new Date(expiresAt) : null;
  const share = await prisma.driveShare.upsert({
    where: { nodeId_userId: { nodeId: id, userId: "" } },
    update: { ...(expiresAtDate !== null ? { expiresAt: expiresAtDate } : { expiresAt: null }) },
    create: { nodeId: id, tipus: "PUBLIC", ...(expiresAtDate ? { expiresAt: expiresAtDate } : {}) },
  }).catch(async () => {
    // Si falla l'upsert per constraint, crear directament o actualitzar existent
    const existing = await prisma.driveShare.findFirst({ where: { nodeId: id, tipus: "PUBLIC" } });
    if (existing) {
      return prisma.driveShare.update({
        where: { id: existing.id },
        data: { expiresAt: expiresAtDate },
      });
    }
    return prisma.driveShare.create({ data: { nodeId: id, tipus: "PUBLIC", ...(expiresAtDate ? { expiresAt: expiresAtDate } : {}) } });
  });

  return Response.json(share, { status: 201 });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  const { id } = await params;
  if (!await canManage(session.user.id, session.user.role, id)) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  // SEC-013: shareId passat al body (no a la query string) per a operacions destructives
  let body: { shareId?: string } = {};
  try { body = await req.json(); } catch { /* body opcional */ }

  // Compatibilitat temporal: acceptar query string com a fallback
  const shareId = body.shareId ?? new URL(req.url).searchParams.get("shareId");
  if (!shareId) return errorResponse("Cal indicar shareId", "VALIDATION_ERROR", 400);

  // Verificar que el share pertany al node indicat (evitar IDOR)
  const share = await prisma.driveShare.findUnique({ where: { id: shareId } });
  if (!share || share.nodeId !== id) return errorResponse("Not found", "NOT_FOUND", 404);

  await prisma.driveShare.delete({ where: { id: shareId } });
  return Response.json({ success: true });
}
