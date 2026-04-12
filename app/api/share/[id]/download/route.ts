// GET /api/share/[id]/download — descàrrega pública (sense login, per token PUBLIC)
// El id es verifica contra DriveShare.tipus = PUBLIC
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, audit } from "@/lib/audit-logger";
import { createReadStream } from "fs";
import { decryptFile, decryptFileKey } from "@/lib/file-encryption";
import { readFileSync } from "fs";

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

  // SEC-001: Search by token, NOT nodeId - prevents IDOR
  const share = await prisma.driveShare.findFirst({
    where: { token: id, tipus: "PUBLIC" },
    include: {
      node: {
        select: {
          nom: true,
          mimetype: true,
          rutaFisica: true,
          eliminat: true,
          mida: true,
          // SEC-002: Include encryption metadata for decryption
          encryptedFileKey: true,
          encryptionIV: true,
          encryptionAuthTag: true,
        },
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

  // SEC-004: Audit public share access
  await audit({
    action: "DRIVE_SHARE_ACCESS",
    resource: "DriveNode",
    resourceId: share.nodeId,
    details: { shareId: share.id, anonymous: true },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
  }).catch(() => null);  // Never break download due to audit failure

  const mime = share.node.mimetype ?? "application/octet-stream";
  const filename = encodeURIComponent(share.node.nom);

  // SEC-002: Decrypt if file is encrypted
  try {
    const abs = resolvePhysicalPath(share.node.rutaFisica);
    let buffer: Buffer;

    if (share.node.encryptedFileKey && share.node.encryptionIV && share.node.encryptionAuthTag) {
      // File is encrypted: decrypt it
      try {
        const encryptedBuffer = readFileSync(abs);
        const fileKey = decryptFileKey(share.node.encryptedFileKey, share.node.nom);
        const iv = Buffer.from(share.node.encryptionIV, "hex");
        const authTag = Buffer.from(share.node.encryptionAuthTag, "hex");

        const decrypted = decryptFile(encryptedBuffer, fileKey, iv, authTag, share.node.nom);
        buffer = decrypted.buffer;
      } catch (decryptErr) {
        console.error(`[download] Failed to decrypt file ${share.node.nom}:`, decryptErr);
        return errorResponse("Error desxifrant fitxer", "INTERNAL_SERVER_ERROR", 500);
      }
    } else {
      // File is not encrypted: read as-is
      buffer = readFileSync(abs);
    }

    const headers: Record<string, string> = {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Length": buffer.length.toString(),
    };

    return new Response(buffer, { headers });
  } catch (err) {
    console.error(`[download] File access error:`, err);
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }
}
