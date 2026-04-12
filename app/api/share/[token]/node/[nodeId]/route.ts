// GET /api/share/[token]/node/[nodeId]
// Descarrega un fitxer concret que és descendent d'una carpeta compartida públicament.
// No requereix login. Valida que el fitxer és accessible via el token.

import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { readFile } from "@/lib/drive-storage";

/** Comprova que targetId és descendent de rootId. */
async function isDescendantOf(rootId: string, targetId: string): Promise<boolean> {
  if (rootId === targetId) return true;
  let currentId: string | null = targetId;
  const visited = new Set<string>();
  while (currentId) {
    if (currentId === rootId) return true;
    if (visited.has(currentId)) break;
    visited.add(currentId);
    const n = await prisma.driveNode.findUnique({
      where: { id: currentId },
      select: { parentId: true },
    });
    currentId = n?.parentId ?? null;
  }
  return false;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string; nodeId: string }> }
) {
  const { token, nodeId } = await params;
  const { searchParams } = new URL(req.url);
  const inline = searchParams.get("inline") === "1";

  // Valida token
  const share = await prisma.driveShare.findUnique({
    where: { token },
    include: { node: { select: { id: true, tipus: true, eliminat: true } } },
  });

  if (!share || share.tipus !== "PUBLIC" || share.node.eliminat) {
    return errorResponse("Link no vàlid", "NOT_FOUND", 404);
  }
  if (share.expiresAt && share.expiresAt < new Date()) {
    return errorResponse("Link caducat", "GONE", 410);
  }

  const rootId = share.node.id;

  // Valida que nodeId és el node arrel o un descendent
  const isRoot = nodeId === rootId;
  if (!isRoot) {
    const valid = await isDescendantOf(rootId, nodeId);
    if (!valid) return errorResponse("Fitxer no autoritzat", "FORBIDDEN", 403);
  }

  // Obté el fitxer
  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: { nom: true, mimetype: true, rutaFisica: true, eliminat: true, tipus: true },
  });

  if (!node || node.eliminat || node.tipus !== "FITXER" || !node.rutaFisica) {
    return errorResponse("Fitxer no disponible", "NOT_FOUND", 404);
  }

  let buffer: Buffer;
  try {
    buffer = await readFile(node.rutaFisica);
  } catch {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }

  const mime = node.mimetype ?? "application/octet-stream";
  const filename = encodeURIComponent(node.nom);
  const disposition = inline ? "inline" : `attachment; filename*=UTF-8''${filename}`;

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": disposition,
      "Content-Length": buffer.length.toString(),
    },
  });
}
