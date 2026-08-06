// GET    /api/drive/nodes/[id]/share — obté l'estat de compartició
// POST   /api/drive/nodes/[id]/share — afegeix/modifica compartició
// DELETE /api/drive/nodes/[id]/share — elimina compartició
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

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
      select: {
        id: true,
        tipus: true,
        userId: true,
        grupId: true,
        permis: true,
        expiresAt: true,
        createdAt: true,
        user: { select: { id: true, name: true, email: true } },
        grup: { select: { id: true, nom: true, color: true, _count: { select: { membres: true } } } },
      },
    }),
  ]);

  return Response.json({ esCompartit: node?.esCompartit, shares });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive.compartir", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;
  if (!await canManage(session.user.id, session.user.role, id)) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const { tipus, userId, grupId, esCompartit, expiresAt, permis } = body as {
    tipus?: string;
    userId?: string;
    grupId?: string;
    esCompartit?: boolean;
    expiresAt?: string;
    permis?: "LECTURA" | "ESCRIPTURA";
  };

  const permisValue = permis === "LECTURA" ? "LECTURA" : "ESCRIPTURA";

  // Canviar Espai Comú
  if (typeof esCompartit === "boolean") {
    await prisma.driveNode.update({ where: { id }, data: { esCompartit } });
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: esCompartit ? "DRIVE_SHARE_CREATE" : "DRIVE_SHARE_DELETE",
      resource: "DriveNode", resourceId: id,
      details: { tipus: "ESPAI_COMU", esCompartit },
      outcome: "SUCCESS", severity: "WARN",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    return Response.json({ success: true, esCompartit });
  }

  if (!tipus || !["PUBLIC", "USER", "GRUP"].includes(tipus)) {
    return errorResponse("Tipus invàlid", "VALIDATION_ERROR", 400);
  }

  // USER share
  if (tipus === "USER") {
    if (!userId) return errorResponse("Cal indicar userId", "VALIDATION_ERROR", 400);
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) return errorResponse("Usuari no trobat", "NOT_FOUND", 404);

    const share = await prisma.driveShare.upsert({
      where: { nodeId_userId: { nodeId: id, userId } },
      update: { permis: permisValue },
      create: { nodeId: id, tipus: "USER", userId, permis: permisValue },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "DRIVE_SHARE_CREATE", resource: "DriveNode", resourceId: id,
      details: { tipus: "USER", targetUserId: userId, permis: permisValue, shareId: share.id },
      outcome: "SUCCESS", severity: "WARN",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    return Response.json(share, { status: 201 });
  }

  // GRUP share
  if (tipus === "GRUP") {
    if (!grupId) return errorResponse("Cal indicar grupId", "VALIDATION_ERROR", 400);
    const grup = await prisma.grup.findUnique({ where: { id: grupId }, select: { id: true } });
    if (!grup) return errorResponse("Grup no trobat", "NOT_FOUND", 404);

    const share = await prisma.driveShare.upsert({
      where: { nodeId_grupId: { nodeId: id, grupId } },
      update: { permis: permisValue },
      create: { nodeId: id, tipus: "GRUP", grupId, permis: permisValue },
      include: { grup: { select: { id: true, nom: true, color: true, _count: { select: { membres: true } } } } },
    });
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "DRIVE_SHARE_CREATE", resource: "DriveNode", resourceId: id,
      details: { tipus: "GRUP", grupId, permis: permisValue, shareId: share.id },
      outcome: "SUCCESS", severity: "WARN",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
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
    const existing = await prisma.driveShare.findFirst({ where: { nodeId: id, tipus: "PUBLIC" } });
    if (existing) {
      return prisma.driveShare.update({ where: { id: existing.id }, data: { expiresAt: expiresAtDate } });
    }
    return prisma.driveShare.create({ data: { nodeId: id, tipus: "PUBLIC", ...(expiresAtDate ? { expiresAt: expiresAtDate } : {}) } });
  });

  // Compartició pública: exposa el fitxer sense autenticació → severitat crítica
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "DRIVE_SHARE_CREATE", resource: "DriveNode", resourceId: id,
    details: { tipus: "PUBLIC", shareId: share.id, expiresAt: expiresAtDate?.toISOString() ?? null },
    outcome: "SUCCESS", severity: "CRITICAL",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return Response.json(share, { status: 201 });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive.compartir", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;
  if (!await canManage(session.user.id, session.user.role, id)) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  let body: { shareId?: string } = {};
  try { body = await req.json(); } catch { /* body opcional */ }

  const shareId = body.shareId ?? new URL(req.url).searchParams.get("shareId");
  if (!shareId) return errorResponse("Cal indicar shareId", "VALIDATION_ERROR", 400);

  const share = await prisma.driveShare.findUnique({ where: { id: shareId } });
  if (!share || share.nodeId !== id) return errorResponse("Not found", "NOT_FOUND", 404);

  await prisma.driveShare.delete({ where: { id: shareId } });
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "DRIVE_SHARE_DELETE", resource: "DriveNode", resourceId: id,
    details: { shareId, tipus: share.tipus },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return Response.json({ success: true });
}
