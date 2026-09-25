// GET/POST /api/drive/nodes/[id]/carpeta-suggerida — carpeta suggerida per la IA
//  GET  → { carpeta: { id, nom } | null }  (només si l'usuari la pot veure)
//  POST { accio: "moure" | "descartar" }
//       "moure": mou el node a la carpeta suggerida amb la MATEIXA validació que
//       PUT /api/drive/nodes/[id] (es crida el mateix handler); el PUT buida el suggeriment.
//       "descartar": buida el suggeriment.
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";
import { PUT as putNode } from "../route";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  const acc = await getNodeAccess(session.user, id);
  if (!acc.node || !acc.canView) return errorResponse("No trobat", "NOT_FOUND", 404);

  const node = await prisma.driveNode.findUnique({ where: { id }, select: { carpetaSuggeridaId: true } });
  const carpetaId = node?.carpetaSuggeridaId;
  if (!carpetaId) return Response.json({ carpeta: null });

  const destAcc = await getNodeAccess(session.user, carpetaId);
  if (!destAcc.node || !destAcc.canView || destAcc.node.tipus !== "CARPETA") {
    return Response.json({ carpeta: null });
  }
  return Response.json({
    carpeta: { id: carpetaId, nom: destAcc.node.nom, canEdit: destAcc.canEdit },
  });
}

export async function POST(req: NextRequest, ctx: Params) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await ctx.params;
  const acc = await getNodeAccess(session.user, id);
  if (!acc.node || !acc.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!acc.canEdit) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const accio = (body as { accio?: unknown } | null)?.accio;
  if (accio !== "moure" && accio !== "descartar") {
    return errorResponse("accio ha de ser \"moure\" o \"descartar\"", "VALIDATION_ERROR", 400);
  }

  const node = await prisma.driveNode.findUnique({ where: { id }, select: { carpetaSuggeridaId: true } });
  const carpetaId = node?.carpetaSuggeridaId ?? null;
  if (!carpetaId) return errorResponse("Aquest element no té cap carpeta suggerida", "CONFLICT", 409);

  if (accio === "descartar") {
    await prisma.driveNode.update({ where: { id }, data: { carpetaSuggeridaId: null } });
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "DRIVE_NODE_UPDATE",
      resource: "DriveNode",
      resourceId: id,
      details: { carpetaSuggerida: { accio, carpetaId } },
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
    return Response.json({ ok: true, carpetaSuggeridaId: null });
  }

  // "moure": mateix camí que PUT nodes/[id] { parentId } (permisos de destí,
  // comparticions, Espai Comú, cicles, quota, auditoria i reindexació)
  const headers = new Headers(req.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  const putReq = new NextRequest(req.url, {
    method: "PUT",
    headers,
    body: JSON.stringify({ parentId: carpetaId }),
  });
  return putNode(putReq, { params: Promise.resolve({ id }) });
}
