// GET /api/share/[id]/preview — previsualització pública inline (sense login)
import { NextRequest } from "next/server";
import { createReadStream } from "fs";
import { stat } from "fs/promises";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { readFile, resolvePhysicalPath } from "@/lib/drive-storage";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // SEC-001: Search by token, NOT nodeId - prevents IDOR
  const share = await prisma.driveShare.findFirst({
    where: { token: id, tipus: "PUBLIC" },
    include: {
      node: {
        select: { nom: true, mimetype: true, rutaFisica: true, eliminat: true },
      },
    },
  });

  if (!share || share.node.eliminat) {
    return errorResponse("Fitxer no trobat o ja no és públic", "NOT_FOUND", 404);
  }

  if (share.expiresAt && share.expiresAt < new Date()) {
    return errorResponse("El link públic ha caducat", "GONE", 410);
  }

  if (!share.node.rutaFisica) {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }

  const mime = share.node.mimetype?.toLowerCase() ?? "application/octet-stream";
  const absPath = resolvePhysicalPath(share.node.rutaFisica);

  // Vídeo i àudio: streaming amb Range
  if (mime.startsWith("video/") || mime.startsWith("audio/")) {
    let fileSize: number;
    try {
      const fileStat = await stat(absPath);
      fileSize = fileStat.size;
    } catch {
      return errorResponse("Fitxer físic no trobat", "NOT_FOUND", 404);
    }

    const rangeHeader = req.headers.get("range");
    if (rangeHeader) {
      const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = match[2] ? parseInt(match[2], 10) : Math.min(start + 2_097_152, fileSize - 1);
        const safeEnd = Math.min(end, fileSize - 1);
        const stream = createReadStream(absPath, { start, end: safeEnd });
        const readable = new ReadableStream({
          start(controller) {
            stream.on("data", (c) => controller.enqueue(c instanceof Buffer ? c : Buffer.from(c)));
            stream.on("end", () => controller.close());
            stream.on("error", (err) => controller.error(err));
          },
          cancel() { stream.destroy(); },
        });
        return new Response(readable, {
          status: 206,
          headers: {
            "Content-Type": mime,
            "Content-Range": `bytes ${start}-${safeEnd}/${fileSize}`,
            "Accept-Ranges": "bytes",
            "Content-Length": (safeEnd - start + 1).toString(),
          },
        });
      }
    }

    const stream = createReadStream(absPath);
    const readable = new ReadableStream({
      start(controller) {
        stream.on("data", (c) => controller.enqueue(c instanceof Buffer ? c : Buffer.from(c)));
        stream.on("end", () => controller.close());
        stream.on("error", (err) => controller.error(err));
      },
      cancel() { stream.destroy(); },
    });
    return new Response(readable, {
      headers: { "Content-Type": mime, "Content-Length": fileSize.toString(), "Accept-Ranges": "bytes", "Content-Disposition": "inline" },
    });
  }

  // Imatges i PDF: inline
  let buffer: Buffer;
  try {
    buffer = await readFile(share.node.rutaFisica);
  } catch {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": "inline",
      "Content-Length": buffer.length.toString(),
    },
  });
}
