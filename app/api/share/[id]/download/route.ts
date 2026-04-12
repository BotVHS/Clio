// GET /api/share/[id]/download — descàrrega pública (sense login, per token PUBLIC)
// El id es verifica contra DriveShare.tipus = PUBLIC
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/audit-logger";
import { createReadStream } from "fs";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // SEC-004: Rate limiting per IP en endpoints públics sense autenticació
  const ip = getClientIp(req) ?? "unknown";
  const rl = checkRateLimit(`share-dl:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return errorResponse("Massa peticions. Torna a intentar-ho més tard.", "RATE_LIMITED", 429);
  }

  const { id } = await params;

  const share = await prisma.driveShare.findFirst({
    where: { nodeId: id, tipus: "PUBLIC" },
    include: {
      node: {
        select: { nom: true, mimetype: true, rutaFisica: true, eliminat: true, mida: true },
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

  const mime = share.node.mimetype ?? "application/octet-stream";
  const filename = encodeURIComponent(share.node.nom);

  // PERF-012: Streaming per evitar càrrega completa en memòria
  try {
    const abs = resolvePhysicalPath(share.node.rutaFisica);
    const stream = createReadStream(abs);
    const headers: Record<string, string> = {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
      "X-Content-Type-Options": "nosniff",
    };
    if (share.node.mida) headers["Content-Length"] = share.node.mida.toString();
    return new Response(stream as unknown as ReadableStream, { headers });
  } catch {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }
}
