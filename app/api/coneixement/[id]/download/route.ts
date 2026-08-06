import { NextRequest } from "next/server";
import { createReadStream } from "fs";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { resolvePhysicalPath } from "@/lib/drive-storage";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkPermission("coneixement", "VIEW");
  if (!perm.ok) return perm.response;

  const doc = await prisma.documentConeixement.findUnique({
    where: { id: params.id },
    select: { id: true, fitxerNom: true, mimetype: true, mida: true, rutaFisica: true },
  });
  if (!doc) return errorResponse("No trobat", "NOT_FOUND", 404);

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "CONEIXEMENT_DOCUMENT_DOWNLOAD",
    resource: "DocumentConeixement",
    resourceId: doc.id,
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);

  try {
    const abs = resolvePhysicalPath(doc.rutaFisica);
    const stream = createReadStream(abs);
    const filename = encodeURIComponent(doc.fitxerNom);
    const headers: Record<string, string> = {
      "Content-Type": doc.mimetype || "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Length": doc.mida.toString(),
    };
    return new Response(stream as unknown as ReadableStream, { headers });
  } catch {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }
}
