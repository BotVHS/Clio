// POST /api/premsa/noticies/[id]/guardar-drive — desa la notícia com a PDF al Drive
//
// Cos (opcional): { carpetaId?: string, force?: boolean }
//  - Sense carpetaId: cadena "Premsa/AAAA-MM" a l'espai personal de l'usuari.
//  - Amb carpetaId: dins d'aquesta carpeta (cal poder-hi editar).
//  - Si ja hi ha un retall d'aquesta notícia que l'usuari pot veure i no es
//    força ni s'indica carpeta, es retorna l'existent (200, jaDesada: true).
// El fitxer queda vinculat a la notícia (DriveEnllac NOTICIA).
// Resposta 201: { id, nom, parentId }.
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { filterViewableIds } from "@/lib/drive-access";
import { ensureFolderChain, resolveUploadTarget } from "@/lib/drive-upload-server";
import { GeneratedSaveError, safeFileName, saveGeneratedFile } from "@/lib/drive-save-generated";
import { buildNoticiaPdf, premsaMesCarpeta, premsaNomFitxer } from "@/lib/premsa-snapshot";
import { isValidEntitatId } from "@/lib/drive-enllacos-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("premsa", "VIEW");
  if (!perm.ok) return perm.response;
  const permDrive = await checkPermission("drive", "EDIT");
  if (!permDrive.ok) return permDrive.response;
  const session = perm.session;
  const { id } = await params;
  if (!isValidEntitatId(id)) return errorResponse("Notícia no trobada", "NOT_FOUND", 404);

  const rl = checkRateLimit(`premsa-desa-drive:${session.user.id}`, 60, 60 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa retalls desats. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  let body: { carpetaId?: unknown; force?: unknown } = {};
  try {
    const text = await req.text();
    if (text.trim()) body = JSON.parse(text);
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }
  const carpetaId = typeof body?.carpetaId === "string" && body.carpetaId ? body.carpetaId : null;
  const force = body?.force === true;

  const noticia = await prisma.noticia.findUnique({
    where: { id },
    select: {
      id: true, titol: true, url: true, autor: true, publicatAt: true,
      contingut: true, resum: true, resumIA: true, temes: true,
      periodic: { select: { nom: true } },
    },
  });
  if (!noticia) return errorResponse("Notícia no trobada", "NOT_FOUND", 404);

  // Retall ja desat (i visible per a l'usuari)?
  if (!carpetaId && !force) {
    const existents = await prisma.driveEnllac.findMany({
      where: { entitatTipus: "NOTICIA", entitatId: id, node: { eliminat: false } },
      select: { nodeId: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    const visibles = await filterViewableIds(session.user, existents.map((e) => e.nodeId));
    if (visibles.length) {
      const n = await prisma.driveNode.findUnique({ where: { id: visibles[0] }, select: { id: true, nom: true, parentId: true } });
      if (n) return Response.json({ ...n, jaDesada: true });
    }
  }

  const reqInfo = { ipAddress: getClientIp(req), userAgent: getUserAgent(req) };
  let target;
  if (carpetaId) {
    const t = await resolveUploadTarget(session.user, carpetaId, false);
    if (!t.ok) return errorResponse(t.error, t.code, t.status);
    target = t.value;
  } else {
    const root = await resolveUploadTarget(session.user, null, false);
    if (!root.ok) return errorResponse(root.error, root.code, root.status);
    const chain = await ensureFolderChain(session.user, root.value, ["Premsa", premsaMesCarpeta(noticia.publicatAt)], reqInfo);
    if (!chain.ok) return errorResponse(chain.error, chain.code, chain.status);
    target = chain.value;
  }

  let creat: { id: string; nom: string; parentId: string | null };
  try {
    const buffer = buildNoticiaPdf(noticia);
    creat = await saveGeneratedFile({
      user: session.user,
      target,
      nom: safeFileName(premsaNomFitxer(noticia), ".pdf"),
      mimetype: "application/pdf",
      buffer,
    });
  } catch (err) {
    if (err instanceof GeneratedSaveError) return errorResponse(err.message, err.code, err.status);
    logger.error({ err, noticiaId: id }, "[premsa] Error desant el retall al Drive");
    return errorResponse("Error desant el retall", "INTERNAL_ERROR", 500);
  }

  await prisma.driveEnllac
    .create({ data: { nodeId: creat.id, entitatTipus: "NOTICIA", entitatId: id, creatPerId: session.user.id } })
    .catch((err) => logger.warn({ err, nodeId: creat.id }, "[premsa] No s'ha pogut vincular el retall"));

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "PREMSA_DESA_DRIVE",
    resource: "DriveNode",
    resourceId: creat.id,
    details: { noticiaId: id, parentId: creat.parentId, carpetaTriada: !!carpetaId },
    outcome: "SUCCESS",
    severity: "INFO",
    ...reqInfo,
  });

  return Response.json(creat, { status: 201 });
}
