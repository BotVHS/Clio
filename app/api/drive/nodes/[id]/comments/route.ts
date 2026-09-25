// GET/POST /api/drive/nodes/[id]/comments — comentaris d'un node
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

import { getNodeAccess, type DriveAccessUser } from "@/lib/drive-access";
import { notifyDriveComment } from "@/lib/notificacions-drive";

/**
 * Llegir i comentar requereixen només canView (lib/drive-access): un
 * destinatari d'una compartició de LECTURA també pot comentar. Publicar exigeix
 * a més el permís de mòdul drive EDIT (checkPermission).
 */
async function checkAccess(user: DriveAccessUser, nodeId: string): Promise<boolean> {
  return (await getNodeAccess(user, nodeId)).canView;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  if (!await checkAccess(session.user, id)) {
    return errorResponse("No trobat", "NOT_FOUND", 404);
  }

  const comments = await prisma.driveComentari.findMany({
    where: { nodeId: id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      text: true,
      resumIA: true,
      createdAt: true,
      user: { select: { id: true, name: true } },
    },
  });

  return Response.json(comments);
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  if (!await checkAccess(session.user, id)) {
    return errorResponse("No trobat", "NOT_FOUND", 404);
  }

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const { text } = body as { text?: string };
  if (!text?.trim()) return errorResponse("El comentari no pot estar buit", "VALIDATION_ERROR", 400);
  if (text.trim().length > 5000) return errorResponse("El comentari no pot superar els 5.000 caràcters", "VALIDATION_ERROR", 400);

  const comment = await prisma.driveComentari.create({
    data: { nodeId: id, userId: session.user.id, text: text.trim() },
    select: {
      id: true,
      text: true,
      resumIA: true,
      createdAt: true,
      user: { select: { id: true, name: true } },
    },
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_COMMENT_CREATE",
    resource: "DriveComentari",
    resourceId: comment.id,
    details: { nodeId: id },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  // Mencions (@[Nom](id) o @nom) i propietari del fitxer: sense bloquejar la resposta
  notifyDriveComment({ nodeId: id, commentId: comment.id, text: comment.text, actor: session.user }).catch(() => null);

  return Response.json(comment, { status: 201 });
}
