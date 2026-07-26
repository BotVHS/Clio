// PUT /api/drive/nodes/[id]/content — desar edicions in-browser
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { generatePhysicalPath, writeFile, getFileSize } from "@/lib/drive-storage";
import { jsonToXlsx, htmlToDocx } from "@/lib/drive-ia";
import { indexDriveNode } from "@/lib/drive-search";
import { checkPermission } from "@/lib/api-permissions";

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: { nom: true, mimetype: true, rutaFisica: true, ownerId: true, esCompartit: true, eliminat: true },
  });

  if (!node || node.eliminat) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  if (!node.esCompartit && node.ownerId !== session.user.id && session.user.role !== "ADMIN") {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const { type, content, sheets } = body as { type?: string; content?: string; sheets?: { name: string; rows: string[][] }[] };

  const mime = node.mimetype?.toLowerCase() ?? "";
  let buffer: Buffer;

  if (
    (mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" || mime === "application/vnd.ms-excel") &&
    sheets
  ) {
    buffer = jsonToXlsx({ sheets });
  } else if (
    (mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
     mime === "application/msword" ||
     mime === "application/vnd.oasis.opendocument.text") &&
    content
  ) {
    buffer = await htmlToDocx(content);
  } else if (mime.startsWith("text/") && content !== undefined) {
    buffer = Buffer.from(content, "utf-8");
  } else {
    return errorResponse("Tipus de fitxer no editable o dades incorrectes", "UNSUPPORTED_TYPE", 415);
  }

  // Crear nova versió
  const lastVersion = await prisma.driveVersion.findFirst({
    where: { nodeId: id },
    orderBy: { versio: "desc" },
    select: { versio: true },
  });
  const nextVersionNum = (lastVersion?.versio ?? 0) + 1;

  // Desar còpia de la versió anterior si existeix
  if (node.rutaFisica) {
    const versionPath = generatePhysicalPath(`v${nextVersionNum}_${node.nom}`, node.esCompartit ? null : node.ownerId, node.esCompartit);
    try {
      const { copyFile } = await import("@/lib/drive-storage");
      await copyFile(node.rutaFisica, versionPath);
      await prisma.driveVersion.create({
        data: {
          nodeId: id,
          versio: nextVersionNum,
          rutaFisica: versionPath,
          mida: await getFileSize(node.rutaFisica),
          creatPer: session.user.id,
        },
      });
    } catch {
      // Si falla la còpia de versió, continuem igualment
    }
  }

  // Escriure contingut nou
  const newPath = node.rutaFisica ?? generatePhysicalPath(node.nom, node.esCompartit ? null : node.ownerId, node.esCompartit);
  await writeFile(newPath, buffer);

  await prisma.driveNode.update({
    where: { id },
    data: { rutaFisica: newPath, mida: BigInt(buffer.length) },
  });

  indexDriveNode(id).catch(() => null);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_VIEW",
    resource: "DriveNode",
    resourceId: id,
    details: { action: "content_save", type },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true, version: nextVersionNum + 1 });
}
