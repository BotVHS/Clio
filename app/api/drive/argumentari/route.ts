// POST /api/drive/argumentari — genera un argumentari (DOCX) a partir de fitxers o d'una carpeta
//
// Cos: { tema: string (≤500), carpetaId?: string, nodeIds?: string[] }
// Cal drive.ia i poder veure TOTES les fonts indicades; el DOCX es desa al
// costat de les fonts (la carpeta indicada o la del primer node; cal canEdit).
// Resposta 201: { node: { id, nom, parentId }, tema, seccions, descartats, fonts }
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { errorResponse, getPublicOrigin } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { LlmError } from "@/lib/llm";
import { ArgumentariError, generaArgumentari } from "@/lib/drive-argumentari";
import { MAX_TEMA } from "@/lib/drive-argumentari-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_NODE_IDS = 100;

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive.ia", "VIEW");
  if (!perm.ok) return perm.response;
  const permDrive = await checkPermission("drive", "EDIT");
  if (!permDrive.ok) return permDrive.response;
  const session = perm.session;

  let body: { tema?: unknown; carpetaId?: unknown; nodeIds?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }
  const tema = typeof body?.tema === "string" ? body.tema.replace(/\s+/g, " ").trim() : "";
  if (!tema) return errorResponse("Cal indicar el tema", "VALIDATION_ERROR", 400);
  if (tema.length > MAX_TEMA) return errorResponse(`El tema és massa llarg (màxim ${MAX_TEMA} caràcters)`, "VALIDATION_ERROR", 400);

  const carpetaId = typeof body.carpetaId === "string" && body.carpetaId ? body.carpetaId : null;
  let nodeIds: string[] = [];
  if (body.nodeIds !== undefined) {
    if (!Array.isArray(body.nodeIds) || body.nodeIds.some((x) => typeof x !== "string" || !x)) {
      return errorResponse("nodeIds ha de ser una llista d'identificadors", "VALIDATION_ERROR", 400);
    }
    nodeIds = Array.from(new Set(body.nodeIds as string[]));
    if (nodeIds.length > MAX_NODE_IDS) return errorResponse(`Com a màxim ${MAX_NODE_IDS} elements`, "VALIDATION_ERROR", 400);
  }
  if (!carpetaId && !nodeIds.length) return errorResponse("Cal indicar una carpeta o uns fitxers", "VALIDATION_ERROR", 400);

  // Embedding + cerca universal + crida llarga al LLM: límit per usuari
  const rl = checkRateLimit(`drive-argumentari:${session.user.id}`, 10, 60 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa argumentaris. Torna-ho a provar d'aquí a una estona.", "RATE_LIMITED", 429);

  const auditBase = {
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_ARGUMENTARI_CREATE" as const,
    resource: "DriveNode",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  };

  try {
    const r = await generaArgumentari({ user: session.user, tema, carpetaId, nodeIds, origen: getPublicOrigin(req) });
    await audit({
      ...auditBase,
      resourceId: r.node.id,
      outcome: "SUCCESS",
      severity: "INFO",
      details: {
        temaLen: tema.length,
        carpetaId,
        nodeIds: nodeIds.length || undefined,
        fonts: r.fonts.filter((f) => f.nodeId).map((f) => f.nodeId),
        parentId: r.node.parentId,
        provider: r.provider,
      },
    });
    return Response.json(r, { status: 201 });
  } catch (err) {
    if (err instanceof ArgumentariError) return errorResponse(err.message, err.code, err.status);
    if (err instanceof LlmError) {
      logger.error({ err }, "[drive-argumentari] Error del LLM");
      await audit({ ...auditBase, resourceId: carpetaId ?? nodeIds[0], outcome: "FAILURE", severity: "WARN", details: { error: "llm" } });
      return errorResponse("El servei d'IA no està disponible", "BAD_GATEWAY", 502);
    }
    logger.error({ err }, "[drive-argumentari] Error generant l'argumentari");
    return errorResponse("Error generant l'argumentari", "INTERNAL_ERROR", 500);
  }
}
