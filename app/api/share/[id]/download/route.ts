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
import { readFileSync, statSync } from "fs";

// SEC-HOTFIX: Memory safety - limit in-memory reads to 512MB, stream larger files
const MAX_MEMORY_FILE_SIZE = 512 * 1024 * 1024; // 512 MB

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
    await audit({
      action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode",
      details: { reason: "TOKEN_INVALID_O_ELIMINAT", anonymous: true },
      outcome: "FAILURE", severity: "WARN", ipAddress: getClientIp(req),
    }).catch(() => null);
    return errorResponse("Fitxer no trobat o ja no és públic", "NOT_FOUND", 404);
  }

  if (share.expiresAt && share.expiresAt < new Date()) {
    await audit({
      action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode", resourceId: share.nodeId,
      details: { reason: "CADUCAT", anonymous: true },
      outcome: "FAILURE", severity: "WARN", ipAddress: getClientIp(req),
    }).catch(() => null);
    return errorResponse("El link públic ha caducat", "GONE", 410);
  }

  if (!share.node.rutaFisica) {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }

  // SEC-HOTFIX: Validate file size to prevent OOM/DoS attacks
  const abs = resolvePhysicalPath(share.node.rutaFisica);
  let fileSize: number;
  try {
    const stats = statSync(abs);
    fileSize = stats.size;
    // Prevent absurdly large files (>3GB is the upload limit)
    if (fileSize > 3 * 1024 * 1024 * 1024) {
      return errorResponse("Fitxer massa gran", "BAD_REQUEST", 400);
    }
  } catch {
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

  // SEC-HOTFIX: For large unencrypted files, use streaming. For encrypted files >512MB, reject (can't stream decrypt safely).
  const isEncrypted = !!(share.node.encryptedFileKey && share.node.encryptionIV && share.node.encryptionAuthTag);

  if (isEncrypted && fileSize > MAX_MEMORY_FILE_SIZE) {
    return errorResponse("Fitxer xifrat massa gran per descarregar (>512MB)", "BAD_REQUEST", 400);
  }

  // SEC-002: Decrypt if file is encrypted (small files only)
  try {
    let buffer: Buffer;

    if (isEncrypted) {
      // File is encrypted: decrypt it (guaranteed ≤512MB due to check above)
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

      const headers: Record<string, string> = {
        "Content-Type": mime,
        "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Length": buffer.length.toString(),
      };

      return new Response(buffer, { headers });
    } else {
      // File is not encrypted: stream for any size
      const stream = createReadStream(abs);
      const headers: Record<string, string> = {
        "Content-Type": mime,
        "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Length": fileSize.toString(),
      };

      return new Response(stream as any, { headers });
    }
  } catch (err) {
    console.error(`[download] File access error:`, err);
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }
}
