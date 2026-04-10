// GET/PUT/DELETE /api/drive/nodes/[id]
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { indexDriveNode, unindexDriveNode } from "@/lib/drive-search";
import { decrementUsed } from "@/lib/drive-quota";

async function canAccess(userId: string, role: string, nodeId: string) {
  const node = await prisma.driveNode.findUnique({ where: { id: nodeId }, select: { ownerId: true, esCompartit: true, eliminat: true } });
  if (!node) return null;
  if (role === "ADMIN") return node;
  if (node.esCompartit) return node;
  if (node.ownerId === userId) return node;
  return null;
}

// ─── GET ─────────────────────────────────────────────────────────────────────

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { id } = await params;
  const node = await canAccess(session.user.id, session.user.role, id);
  if (!node) return errorResponse("No trobat", "NOT_FOUND", 404);

  const full = await prisma.driveNode.findUnique({
    where: { id },
    include: { _count: { select: { fills: true, versions: true, comentaris: true } } },
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_VIEW",
    resource: "DriveNode",
    resourceId: id,
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ ...full, mida: full?.mida?.toString() ?? null });
}

// ─── PUT ─────────────────────────────────────────────────────────────────────

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { id } = await params;
  const access = await canAccess(session.user.id, session.user.role, id);
  if (!access) return errorResponse("No trobat", "NOT_FOUND", 404);

  // Operacions de propietari/admin únicament
  if (!access.esCompartit && access.ownerId !== session.user.id && session.user.role !== "ADMIN") {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const { nom, parentId, estelat, color, tags } = body as { nom?: string; parentId?: string; estelat?: boolean; color?: string | null; tags?: string[] };

  const data: Record<string, unknown> = {};
  if (nom !== undefined) data.nom = nom.trim();
  if (parentId !== undefined) data.parentId = parentId;
  if (estelat !== undefined) data.estelat = estelat;
  if (color !== undefined) data.color = color;
  if (tags !== undefined) data.tags = tags;

  const updated = await prisma.driveNode.update({ where: { id }, data });

  let action: "DRIVE_NODE_RENAME" | "DRIVE_NODE_MOVE" | "DRIVE_NODE_STAR" | "DRIVE_NODE_UPDATE" = "DRIVE_NODE_RENAME";
  if (parentId !== undefined) action = "DRIVE_NODE_MOVE";
  if (estelat !== undefined) action = "DRIVE_NODE_STAR";
  if (color !== undefined) action = "DRIVE_NODE_UPDATE";

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action,
    resource: "DriveNode",
    resourceId: id,
    details: data,
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  indexDriveNode(id).catch(() => null);

  return Response.json({ ...updated, mida: updated.mida?.toString() ?? null });
}

// ─── DELETE ──────────────────────────────────────────────────────────────────

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { id } = await params;
  const access = await canAccess(session.user.id, session.user.role, id);
  if (!access) return errorResponse("No trobat", "NOT_FOUND", 404);

  if (!access.esCompartit && access.ownerId !== session.user.id && session.user.role !== "ADMIN") {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  const { searchParams } = new URL(req.url);
  const permanent = searchParams.get("permanent") === "1";

  if (permanent && session.user.role !== "ADMIN") {
    return errorResponse("Eliminació permanent: cal ser admin", "FORBIDDEN", 403);
  }

  if (permanent) {
    const node = await prisma.driveNode.findUnique({ where: { id }, select: { mida: true, ownerId: true } });
    await prisma.driveNode.delete({ where: { id } });
    if (node?.mida && node.ownerId) {
      await decrementUsed(node.ownerId, node.mida).catch(() => null);
    }
    unindexDriveNode(id).catch(() => null);
  } else {
    await prisma.driveNode.update({ where: { id }, data: { eliminat: true, eliminatAt: new Date() } });
  }

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_DELETE",
    resource: "DriveNode",
    resourceId: id,
    details: { permanent },
    outcome: "SUCCESS",
    severity: permanent ? "WARN" : "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true });
}
