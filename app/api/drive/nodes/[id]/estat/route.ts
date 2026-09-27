// GET   /api/drive/nodes/[id]/estat → { estat, canEdit }
// PATCH /api/drive/nodes/[id]/estat  { estat: "ESBORRANY"|"REVISIO"|"APROVAT"|"ARXIVAT"|null }
// Canviar l'estat requereix poder editar el node. REVISIO → APROVAT notifica el
// propietari i els assignats de les tasques del node (vegeu lib/drive-tasques.ts).
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";
import { checkRateLimit } from "@/lib/rate-limit";
import { isAprovacio, isDriveEstat } from "@/lib/drive-tasques-core";
import { notifyAprovacio } from "@/lib/drive-tasques";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  const acc = await getNodeAccess(perm.session.user, id);
  if (!acc.node || !acc.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  const node = await prisma.driveNode.findUnique({ where: { id }, select: { estat: true } });
  return Response.json({ estat: node?.estat ?? null, canEdit: acc.canEdit });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive:estat:${session.user.id}`, 120, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { id } = await params;
  const acc = await getNodeAccess(session.user, id);
  if (!acc.node || !acc.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!acc.canEdit) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const estat = (body as { estat?: unknown } | null)?.estat;
  if (estat !== null && !isDriveEstat(estat)) {
    return errorResponse("Estat invàlid", "VALIDATION_ERROR", 400);
  }

  const prev = await prisma.driveNode.findUnique({ where: { id }, select: { estat: true, nom: true, ownerId: true } });
  if (!prev) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (prev.estat === estat) return Response.json({ estat });

  await prisma.driveNode.update({ where: { id }, data: { estat } });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_ESTAT",
    resource: "DriveNode",
    resourceId: id,
    details: { de: prev.estat, a: estat },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  if (isAprovacio(prev.estat, estat)) {
    notifyAprovacio({ id, nom: prev.nom, ownerId: prev.ownerId }, { id: session.user.id, name: session.user.name }).catch(() => null);
  }

  return Response.json({ estat });
}
