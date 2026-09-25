// GET /api/share/[id]/node/[nodeId]
// Descarrega un fitxer concret que és descendent d'una carpeta compartida públicament.
// No requereix login. Valida que el fitxer és accessible via el token.

import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { createReadStream } from "fs";
import fs from "fs/promises";
import { Readable } from "stream";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { isDescendantOf } from "@/lib/drive-tree";

// Tipus que el navegador pot executar (XSS a l'origen de l'app si es serveixen inline)
const ACTIVE_MIME = /^(text\/html|application\/xhtml\+xml|image\/svg\+xml|text\/xml|application\/xml|text\/javascript|application\/javascript)/i;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; nodeId: string }> }
) {
  const { id, nodeId } = await params;
  const { searchParams } = new URL(req.url);
  const inline = searchParams.get("inline") === "1";

  // Valida token
  const share = await prisma.driveShare.findUnique({
    where: { token: id },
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

  // Streaming des del disc (no carregar fitxers grans en memòria)
  let abs: string;
  let size: number;
  try {
    abs = resolvePhysicalPath(node.rutaFisica);
    size = (await fs.stat(abs)).size;
  } catch {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }

  const mime = node.mimetype ?? "application/octet-stream";
  const filename = encodeURIComponent(node.nom);
  // Contingut actiu (HTML/SVG/XML) mai inline: es forçaria l'execució a l'origen de l'app
  const canInline = inline && !ACTIVE_MIME.test(mime);
  const disposition = canInline
    ? `inline; filename*=UTF-8''${filename}`
    : `attachment; filename*=UTF-8''${filename}`;

  const stream = Readable.toWeb(createReadStream(abs)) as unknown as ReadableStream<Uint8Array>;

  return new Response(stream, {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": disposition,
      "Content-Length": size.toString(),
      "X-Content-Type-Options": "nosniff",
    },
  });
}
