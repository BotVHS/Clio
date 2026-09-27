// /api/drive/nodes/[id]/adaptacions — adaptacions del document per canal
//
//  GET   → { adaptacions: [{ id, canal, text, createdAt, updatedAt, editatPer }], potEditar }
//  POST  { canals: Canal[] } → genera amb IA (drive.ia + canEdit; límit per usuari)
//  PATCH { canal, text }      → edició manual (canEdit)
import { NextRequest } from "next/server";
import type { DriveAdaptacioCanal } from "@prisma/client";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { getNodeAccess } from "@/lib/drive-access";
import { allowTextProcessing } from "@/lib/drive-classificacio";
import { LlmError } from "@/lib/llm";
import { ADAPTACIO_SELECT, AdaptacioError, generaAdaptacions, llistaAdaptacions } from "@/lib/drive-adaptacions";
import { CANALS, isCanal, validaTextCanal, type Canal } from "@/lib/drive-adaptacions-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function carregaNode(id: string) {
  return prisma.driveNode.findUnique({ where: { id }, select: { id: true, tipus: true, eliminat: true } });
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const node = await carregaNode(id);
  if (!node || node.eliminat || node.tipus !== "FITXER") return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  const access = await getNodeAccess(session.user, id);
  if (!access.canView) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);

  return Response.json({
    adaptacions: await llistaAdaptacions(id),
    potEditar: access.canEdit,
    potGenerar: access.canEdit && allowTextProcessing(access.classificacio),
  });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive.ia", "VIEW");
  if (!perm.ok) return perm.response;
  const permDrive = await checkPermission("drive", "EDIT");
  if (!permDrive.ok) return permDrive.response;
  const session = perm.session;
  const { id } = await params;

  let body: { canals?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }
  const raw = Array.isArray(body?.canals) ? body.canals : [];
  if (!raw.length || !raw.every(isCanal)) return errorResponse(`canals ha de ser una llista de: ${CANALS.join(", ")}`, "VALIDATION_ERROR", 400);
  const canals = Array.from(new Set(raw as Canal[]));

  const node = await carregaNode(id);
  if (!node || node.eliminat || node.tipus !== "FITXER") return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  const access = await getNodeAccess(session.user, id);
  if (!access.canView) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  if (!access.canEdit) return errorResponse("Sense permisos", "FORBIDDEN", 403);
  if (!allowTextProcessing(access.classificacio)) {
    return errorResponse("Els documents SECRET no es processen amb IA", "POLICY_BLOCKED", 403);
  }

  const rl = checkRateLimit(`drive-adaptacions:${session.user.id}`, 20, 60 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa generacions. Torna-ho a provar d'aquí a una estona.", "RATE_LIMITED", 429);

  const auditBase = {
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_ADAPTACIO_GENERATE" as const,
    resource: "DriveNode",
    resourceId: id,
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  };
  try {
    const r = await generaAdaptacions({ nodeId: id, canals, userId: session.user.id });
    await audit({ ...auditBase, outcome: "SUCCESS", severity: "INFO", details: { canals: r.generats, provider: r.provider } });
    return Response.json({ adaptacions: await llistaAdaptacions(id), generats: r.generats });
  } catch (err) {
    if (err instanceof AdaptacioError) return errorResponse(err.message, err.code, err.status);
    if (err instanceof LlmError) {
      logger.error({ err }, "[drive-adaptacions] Error del LLM");
      await audit({ ...auditBase, outcome: "FAILURE", severity: "WARN", details: { canals, error: "llm" } });
      return errorResponse("El servei d'IA no està disponible", "BAD_GATEWAY", 502);
    }
    logger.error({ err }, "[drive-adaptacions] Error generant les adaptacions");
    return errorResponse("Error generant les adaptacions", "INTERNAL_ERROR", 500);
  }
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  let body: { canal?: unknown; text?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }
  if (!isCanal(body?.canal)) return errorResponse("Canal invàlid", "VALIDATION_ERROR", 400);
  if (typeof body.text !== "string") return errorResponse("Text requerit", "VALIDATION_ERROR", 400);
  const canal = body.canal;
  const text = body.text.replace(/\r\n?/g, "\n").trim();
  const invalid = validaTextCanal(canal, text);
  if (invalid) return errorResponse(invalid, "VALIDATION_ERROR", 400);

  const node = await carregaNode(id);
  if (!node || node.eliminat || node.tipus !== "FITXER") return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  const access = await getNodeAccess(session.user, id);
  if (!access.canView) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  if (!access.canEdit) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  const existent = await prisma.driveAdaptacio.findUnique({ where: { nodeId_canal: { nodeId: id, canal: canal as DriveAdaptacioCanal } }, select: { id: true } });
  if (!existent) return errorResponse("Encara no hi ha cap adaptació per a aquest canal", "NOT_FOUND", 404);
  const adaptacio = await prisma.driveAdaptacio.update({
    where: { id: existent.id },
    data: { text, editatPerId: session.user.id },
    select: ADAPTACIO_SELECT,
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_ADAPTACIO_UPDATE",
    resource: "DriveNode",
    resourceId: id,
    details: { canal, len: text.length },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  return Response.json({ adaptacio });
}
