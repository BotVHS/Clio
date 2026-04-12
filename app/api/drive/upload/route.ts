// POST /api/drive/upload — pujar fitxers (multipart)
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { generatePhysicalPath, writeFile } from "@/lib/drive-storage";
import { checkQuota, incrementUsed } from "@/lib/drive-quota";
import { processNodeAsync } from "@/lib/drive-ia";
import { indexDriveNode } from "@/lib/drive-search";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  let formData: FormData;
  try { formData = await req.formData(); } catch { return errorResponse("Formulari invàlid", "BAD_REQUEST", 400); }

  const parentId = formData.get("parentId") as string | null;
  const esCompartit = formData.get("esCompartit") === "true";
  const files = formData.getAll("files") as File[];

  if (!files.length) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);

  // Verificar carpeta pare
  if (parentId) {
    const parent = await prisma.driveNode.findUnique({ where: { id: parentId }, select: { ownerId: true, esCompartit: true } });
    if (!parent) return errorResponse("Carpeta pare no trobada", "NOT_FOUND", 404);
    if (!parent.esCompartit && parent.ownerId !== session.user.id && session.user.role !== "ADMIN") {
      return errorResponse("Sense permisos", "FORBIDDEN", 403);
    }
  }

  const created = [];
  const errors: { name: string; error: string }[] = [];

  const MAX_FILE_SIZE = 3 * 1024 * 1024 * 1024; // 3 GB per fitxer

  for (const file of files.slice(0, 20)) { // Max 20 fitxers per petició
    // Validar mida ABANS de llegir en memòria
    if (file.size > MAX_FILE_SIZE) {
      errors.push({ name: file.name, error: "Fitxer massa gran (màxim 3 GB)" });
      continue;
    }

    const bytes = BigInt(file.size);

    // Comprovar quota ABANS de llegir el buffer (només per fitxers propis)
    if (!esCompartit) {
      try {
        await checkQuota(session.user.id, bytes);
      } catch {
        errors.push({ name: file.name, error: "Quota insuficient" });
        continue;
      }
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    // Fetch parent folder's physical path (if any) for organized storage
    let parentFolderPath: string | null = null;
    if (parentId) {
      const parentFolder = await prisma.driveNode.findUnique({
        where: { id: parentId },
        select: { rutaFisica: true, tipus: true },
      });
      if (parentFolder?.rutaFisica && parentFolder.tipus === "CARPETA") {
        parentFolderPath = parentFolder.rutaFisica;
      }
    }

    const relativePath = generatePhysicalPath(
      file.name,
      esCompartit ? null : session.user.id,
      esCompartit,
      parentFolderPath
    );
    await writeFile(relativePath, buffer);

    const node = await prisma.driveNode.create({
      data: {
        nom: file.name,
        tipus: "FITXER",
        ownerId: esCompartit ? null : session.user.id,
        esCompartit,
        parentId: parentId ?? null,
        mimetype: file.type || null,
        mida: bytes,
        rutaFisica: relativePath,
        processatIA: "NO_PROCESSAT",
      },
    });

    if (!esCompartit) {
      await incrementUsed(session.user.id, bytes);
    }

    // IA + indexació en background
    processNodeAsync(node.id).catch(() => null);
    indexDriveNode(node.id).catch(() => null);

    created.push({ id: node.id, nom: node.nom, mida: bytes.toString() });
  }

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_FILE_UPLOAD",
    resource: "DriveNode",
    details: { count: created.length, parentId, esCompartit },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ uploaded: created, errors }, { status: 201 });
}
