// PATCH  /api/drive/shares/[id] — canvia la caducitat {expiresAt: ISO futur | null}
// DELETE /api/drive/shares/[id] — revoca la compartició
// Només el propietari del node o un admin (mateix criteri que nodes/[id]/share).
import { esAdminOMaster } from "@/lib/roles";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { parseExpiresAt } from "@/lib/drive-share-management";
import { getNodeAccess } from "@/lib/drive-access";
import { getEffectiveClassificacio, policyBlockedResponse } from "@/lib/drive-classificacio-server";
import { maxShareDays, resolveShareExpiry } from "@/lib/drive-classificacio";

async function loadManageable(shareId: string, userId: string, role: string) {
  const share = await prisma.driveShare.findUnique({
    where: { id: shareId },
    select: {
      id: true, nodeId: true, tipus: true, userId: true, grupId: true, expiresAt: true,
    },
  });
  if (!share) return { error: errorResponse("No trobat", "NOT_FOUND", 404) } as const;
  // Regla única (lib/drive-access): canManage (propietari o admin), també a la paperera
  if (!esAdminOMaster(role) && !(await getNodeAccess({ id: userId, role }, share.nodeId, { allowTrashed: true })).canManage) {
    // No es revela l'existència de comparticions alienes
    return { error: errorResponse("No trobat", "NOT_FOUND", 404) } as const;
  }
  return { share } as const;
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive.compartir", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  if (!body || typeof body !== "object" || !("expiresAt" in body)) {
    return errorResponse("Cal indicar expiresAt (data ISO o null)", "VALIDATION_ERROR", 400);
  }
  const parsed = parseExpiresAt((body as { expiresAt: unknown }).expiresAt);
  if (!parsed.ok) return errorResponse(parsed.error, "VALIDATION_ERROR", 400);

  const found = await loadManageable(id, session.user.id, session.user.role);
  if ("error" in found) return found.error;
  const { share } = found;

  // Etiqueta de confidencialitat: CONFIDENCIAL/SECRET exigeixen caducitat (≤ 90/30 dies)
  const classificacio = await getEffectiveClassificacio(share.nodeId);
  if (parsed.value === null && maxShareDays(classificacio) !== null) {
    return policyBlockedResponse({
      rule: "SHARE_EXPIRY", classificacio, nodeId: share.nodeId, user: session.user, req, status: 400,
      details: { shareId: id },
    });
  }
  const expiry = resolveShareExpiry(classificacio, parsed.value);
  if (!expiry.ok) {
    return policyBlockedResponse({
      rule: "SHARE_EXPIRY", classificacio, nodeId: share.nodeId, user: session.user, req, message: expiry.error,
      status: 400, details: { shareId: id },
    });
  }

  const updated = await prisma.driveShare.update({
    where: { id },
    data: { expiresAt: parsed.value },
    select: { id: true, expiresAt: true },
  });

  // No hi ha acció específica d'actualització: es registra com a (re)creació,
  // igual que fa POST nodes/[id]/share quan actualitza la caducitat d'un enllaç públic.
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "DRIVE_SHARE_CREATE", resource: "DriveNode", resourceId: share.nodeId,
    details: {
      op: "UPDATE_EXPIRY", shareId: id, tipus: share.tipus,
      previousExpiresAt: share.expiresAt?.toISOString() ?? null,
      expiresAt: parsed.value?.toISOString() ?? null,
    },
    outcome: "SUCCESS", severity: share.tipus === "PUBLIC" ? "CRITICAL" : "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return Response.json({ success: true, id: updated.id, expiresAt: updated.expiresAt });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive.compartir", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const found = await loadManageable(id, session.user.id, session.user.role);
  if ("error" in found) return found.error;
  const { share } = found;

  await prisma.driveShare.delete({ where: { id } });
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "DRIVE_SHARE_DELETE", resource: "DriveNode", resourceId: share.nodeId,
    details: { shareId: id, tipus: share.tipus, via: "shares-manager" },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return Response.json({ success: true });
}
