// PATCH  /api/drive/tasques/[id] { feta?: boolean, text?, venciment?: ISO|null, assignatId? } → TascaJson
// DELETE /api/drive/tasques/[id]
// Qui ha de poder veure el node sempre. Marcar feta/desfer: l'assignat o qui pot
// editar el node. Editar/esborrar: el creador o qui pot editar el node.
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";
import { checkRateLimit } from "@/lib/rate-limit";
import { parseTascaText, parseVenciment } from "@/lib/drive-tasques-core";
import { TASCA_SELECT, notifyTascaAssignada, serializeTasca, userCanViewNode } from "@/lib/drive-tasques";

type Params = { params: Promise<{ id: string }> };

async function loadTasca(id: string) {
  if (!id || id.length > 64) return null;
  return prisma.driveTasca.findUnique({
    where: { id },
    select: { id: true, nodeId: true, assignatId: true, creatPerId: true, text: true, venciment: true },
  });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const userId = session.user.id;

  const rl = checkRateLimit(`drive:tasques:update:${userId}`, 120, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { id } = await params;
  const tasca = await loadTasca(id);
  if (!tasca) return errorResponse("No trobada", "NOT_FOUND", 404);
  const acc = await getNodeAccess(session.user, tasca.nodeId);
  if (!acc.node || !acc.canView) return errorResponse("No trobada", "NOT_FOUND", 404);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const b = (body ?? {}) as { feta?: unknown; text?: unknown; venciment?: unknown; assignatId?: unknown };

  const data: Prisma.DriveTascaUncheckedUpdateInput = {};
  const canToggle = tasca.assignatId === userId || acc.canEdit;
  const canModify = tasca.creatPerId === userId || acc.canEdit;

  if (b.feta !== undefined) {
    if (typeof b.feta !== "boolean") return errorResponse("feta ha de ser booleà", "VALIDATION_ERROR", 400);
    if (!canToggle) return errorResponse("Sense permisos", "FORBIDDEN", 403);
    data.fetaAt = b.feta ? new Date() : null;
  }
  const wantsEdit = b.text !== undefined || b.venciment !== undefined || b.assignatId !== undefined;
  if (wantsEdit && !canModify) return errorResponse("Sense permisos", "FORBIDDEN", 403);
  if (b.text !== undefined) {
    const text = parseTascaText(b.text);
    if (!text) return errorResponse("Cal un text (màxim 500 caràcters)", "VALIDATION_ERROR", 400);
    data.text = text;
  }
  if (b.venciment !== undefined) {
    const v = parseVenciment(b.venciment);
    if (v === "invalid") return errorResponse("Data de venciment invàlida", "VALIDATION_ERROR", 400);
    const changed = (v?.getTime() ?? null) !== (tasca.venciment?.getTime() ?? null);
    data.venciment = v ?? null;
    // Nou venciment → els recordatoris es tornen a enviar
    if (changed) { data.recordatoriEnviatAt = null; data.vencudaAvisadaAt = null; }
  }
  let reassignat: string | null = null;
  if (b.assignatId !== undefined && b.assignatId !== tasca.assignatId) {
    if (typeof b.assignatId !== "string" || b.assignatId.length > 64 || !(await userCanViewNode(b.assignatId, tasca.nodeId))) {
      return errorResponse("Aquesta persona no té accés a l'element", "VALIDATION_ERROR", 400);
    }
    data.assignatId = b.assignatId;
    data.recordatoriEnviatAt = null;
    data.vencudaAvisadaAt = null;
    reassignat = b.assignatId;
  }
  if (!Object.keys(data).length) return errorResponse("No hi ha canvis", "VALIDATION_ERROR", 400);

  const updated = await prisma.driveTasca.update({ where: { id }, data, select: TASCA_SELECT });

  await audit({
    userId,
    userEmail: session.user.email,
    action: "DRIVE_TASCA_UPDATE",
    resource: "DriveTasca",
    resourceId: id,
    details: {
      nodeId: tasca.nodeId,
      ...(b.feta !== undefined ? { feta: b.feta } : {}),
      ...(b.venciment !== undefined ? { venciment: updated.venciment?.toISOString() ?? null } : {}),
      ...(b.text !== undefined ? { text: true } : {}),
      ...(reassignat ? { assignatId: reassignat } : {}),
    },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  if (reassignat) {
    notifyTascaAssignada({ id, nodeId: tasca.nodeId, text: updated.text, assignatId: reassignat }, acc.node.nom, { id: userId, name: session.user.name }).catch(() => null);
  }

  return Response.json(serializeTasca(updated));
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  const tasca = await loadTasca(id);
  if (!tasca) return errorResponse("No trobada", "NOT_FOUND", 404);
  const acc = await getNodeAccess(session.user, tasca.nodeId);
  if (!acc.node || !acc.canView) return errorResponse("No trobada", "NOT_FOUND", 404);
  if (tasca.creatPerId !== session.user.id && !acc.canEdit) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  await prisma.driveTasca.delete({ where: { id } });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_TASCA_DELETE",
    resource: "DriveTasca",
    resourceId: id,
    details: { nodeId: tasca.nodeId, assignatId: tasca.assignatId },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ ok: true });
}
