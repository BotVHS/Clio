// POST /api/drive/nodes/[id]/compromisos/export — desa l'informe DOCX de la
// darrera anàlisi FETA al costat del fitxer (mateixa carpeta; cal poder-hi editar).
// Resposta: { id, nom } del fitxer creat.
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { errorResponse, getPublicOrigin } from "@/lib/api-utils";
import { getNodeAccess } from "@/lib/drive-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { generatePhysicalPath, writeFile, deleteFile } from "@/lib/drive-storage";
import { sha256OfBuffer } from "@/lib/drive-hash";
import { reserveAndIncrementQuota, decrementUsed } from "@/lib/drive-quota";
import { createUploadedFileNode, hiddenTempPathFor, resolveUploadTarget } from "@/lib/drive-upload-server";
import { nomInforme, type CompromisosResultat } from "@/lib/drive-compromisos-core";
import { resultatPerLector } from "@/lib/drive-compromisos";
import { buildInformeCompromisosDocx } from "@/lib/drive-compromisos-docx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("drive.ia", "VIEW");
  if (!perm.ok) return perm.response;
  const permDrive = await checkPermission("drive", "EDIT");
  if (!permDrive.ok) return permDrive.response;
  const session = perm.session;
  const { id } = await params;

  const rl = checkRateLimit(`drive-compromisos-export:${session.user.id}`, 20, 60 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa exportacions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: { id: true, nom: true, tipus: true, eliminat: true, parentId: true, esCompartit: true },
  });
  if (!node || node.eliminat) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  const access = await getNodeAccess(session.user, id);
  if (!access.canView) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);

  const analisi = await prisma.driveAnalisiCompromisos.findFirst({
    where: { nodeId: id, estat: "FET" },
    orderBy: { updatedAt: "desc" },
    select: { resultat: true },
  });
  if (!analisi?.resultat) return errorResponse("Encara no hi ha cap anàlisi feta", "NOT_FOUND", 404);

  // Carpeta del fitxer (cal canEdit); fitxer a l'arrel → mateixa arrel
  const targetRes = await resolveUploadTarget(session.user, node.parentId, node.parentId ? false : node.esCompartit);
  if (!targetRes.ok) return errorResponse(targetRes.error, targetRes.code, targetRes.status);
  const target = targetRes.value;

  // L'informe només conté el que qui l'exporta pot veure
  const resultat = await resultatPerLector(session.user, analisi.resultat as unknown as CompromisosResultat);
  const buffer = await buildInformeCompromisosDocx(resultat, getPublicOrigin(req));
  const bytes = BigInt(buffer.length);
  const nom = nomInforme(node.nom);

  try {
    await reserveAndIncrementQuota(target.quotaUserId, bytes);
  } catch (err) {
    return (err as Error).name === "QuotaExceededError"
      ? errorResponse("Quota insuficient", "QUOTA_EXCEEDED", 413)
      : errorResponse("Error comprovant la quota", "INTERNAL_ERROR", 500);
  }

  const relativePath = generatePhysicalPath(nom, target.esCompartit ? null : target.ownerId, target.esCompartit, target.parentFolderPath);
  const tempPath = hiddenTempPathFor(relativePath);
  let creat: { id: string; nom: string };
  try {
    await writeFile(tempPath, buffer);
    creat = await createUploadedFileNode({
      user: session.user,
      nom,
      mimetype: DOCX_MIME,
      mida: bytes,
      rutaFisica: relativePath,
      target,
      tempPath,
      sha256: sha256OfBuffer(buffer),
    });
  } catch (err) {
    console.error("[drive-compromisos] Error desant l'informe", err);
    await deleteFile(tempPath).catch(() => null);
    await decrementUsed(target.quotaUserId, bytes).catch(() => null);
    return errorResponse("Error desant l'informe", "INTERNAL_ERROR", 500);
  }

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_FILE_UPLOAD",
    resource: "DriveNode",
    resourceId: creat.id,
    details: { origen: "compromisos", sourceNodeId: id, parentId: target.parentId },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ id: creat.id, nom: creat.nom }, { status: 201 });
}
