// GET|HEAD /api/drive/thumb/[id][?w=160|320|640] — miniatura JPEG d'un fitxer del Drive
//
// Contracte:
//   200 image/jpeg · Cache-Control: private, max-age=86400 · ETag (derivat de updatedAt + amplada)
//   304 si If-None-Match coincideix
//   404 si no hi ha miniatura possible (tipus sense miniatura, fitxer inexistent…) → el client
//       ha de fer fallback (icona, o /api/drive/preview/:id per a imatges)
//   401/403 amb les mateixes comprovacions que /api/drive/preview/[id]
//
// Ordre de resolució:
//   1. PDF / imatge → miniatura real generada al vol (sharp / pdf-to-img) i cachejada a disc
//      (.cache/thumbs sota DRIVE_ROOT_PATH). Per a PDFs és la 1a pàgina real, no el placeholder.
//   2. node.thumbPath (JPEG generat per lib/drive-ia.ts) si la generació no és possible.
import { NextRequest } from "next/server";
import { stat, readFile } from "fs/promises";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { checkPermission } from "@/lib/api-permissions";
import { canGenerateThumbnail, resolveMimeType } from "@/lib/drive-file-types";
import { getOrCreateThumbnail, imageResponse, makeEtag, thumbBucket, isNotModified } from "@/lib/drive-preview";
import { getNodeAccess } from "@/lib/drive-access";
import { mustWatermark } from "@/lib/drive-watermark-server";

export const dynamic = "force-dynamic";

const THUMB_CACHE = "private, max-age=86400";

async function handler(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: {
      nom: true, mimetype: true, rutaFisica: true, thumbPath: true, ownerId: true, esCompartit: true,
      eliminat: true, tipus: true, updatedAt: true,
      encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
    },
  });

  if (!node || node.eliminat || node.tipus !== "FITXER") return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  // Mateixa regla que /api/drive/preview/[id] (lib/drive-access)
  const access = await getNodeAccess(session.user, id);
  if (!access.canView) {
    return access.trashed
      ? errorResponse("Fitxer no trobat", "NOT_FOUND", 404)
      : errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  let width = thumbBucket(Number(req.nextUrl.searchParams.get("w")) || 320);
  // Amb marca d'aigua, com a molt 320 px (una miniatura gran seria una còpia llegible sense marca)
  if (width > 320 && (await mustWatermark(access))) width = 320;
  const etag = makeEtag(["thumb-route", id, node.updatedAt.getTime(), width]);
  if (isNotModified(req, etag)) {
    return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": THUMB_CACHE } });
  }

  const mime = resolveMimeType(node.mimetype, node.nom);

  // 1. Generació real (cachejada a disc)
  if (node.rutaFisica && canGenerateThumbnail(mime, node.nom)) {
    try {
      const absPath = resolvePhysicalPath(node.rutaFisica);
      const thumb = await getOrCreateThumbnail({
        absPath, mime, cacheKey: `node:${id}`, width, encryption: node, label: node.nom,
      });
      if (thumb) return imageResponse(req, thumb.buffer, etag, THUMB_CACHE);
    } catch {
      // continuar amb thumbPath
    }
  }

  // 2. Miniatura pre-generada per drive-ia
  if (node.thumbPath) {
    try {
      const abs = resolvePhysicalPath(node.thumbPath);
      const s = await stat(abs);
      if (s.isFile() && s.size > 0 && s.size < 20 * 1024 * 1024) {
        return imageResponse(req, await readFile(abs), etag, THUMB_CACHE);
      }
    } catch {
      // no existeix
    }
  }

  return errorResponse("Sense miniatura", "NOT_FOUND", 404);
}

export { handler as GET, handler as HEAD };
