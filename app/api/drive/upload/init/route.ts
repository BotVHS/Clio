// POST /api/drive/upload/init — inicia una pujada per trossos (resumable)
//
// Cos JSON: { nom, mida, mimetype?, chunkSize?, parentId?, esCompartit?, relativePath? }
// Resposta: { uploadId, chunkSize, totalChunks, received: [] }
import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { parseRelativeDirs, validateInitInput } from "@/lib/drive-upload";
import {
  createUploadSession,
  maybeCleanupStaleSessions,
  resolveUploadTarget,
} from "@/lib/drive-upload-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  // Neteja oportunista de sessions abandonades (allibera quota)
  maybeCleanupStaleSessions();

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const parsed = validateInitInput(body);
  if (!parsed.ok) return errorResponse(parsed.error, "VALIDATION_ERROR", parsed.status);
  const input = parsed.value;

  const dirsRes = parseRelativeDirs((body as Record<string, unknown>).relativePath);
  if (!dirsRes.ok) return errorResponse(dirsRes.error, "VALIDATION_ERROR", 400);

  // Verificar carpeta pare (permisos) — esCompartit s'hereta del pare
  const target = await resolveUploadTarget(session.user, input.parentId, input.esCompartit);
  if (!target.ok) return errorResponse(target.error, target.code, target.status);

  try {
    const res = await createUploadSession({
      userId: session.user.id,
      nom: input.nom,
      mimetype: input.mimetype,
      mida: input.mida,
      chunkSize: input.chunkSize,
      totalChunks: input.totalChunks,
      parentId: target.value.parentId,
      esCompartit: target.value.esCompartit,
      quotaUserId: target.value.quotaUserId,
      dirs: dirsRes.dirs,
    });
    if (!res.ok) return errorResponse(res.error, res.code, res.status);

    return Response.json(
      {
        uploadId: res.meta.uploadId,
        chunkSize: res.meta.chunkSize,
        totalChunks: res.meta.totalChunks,
        received: [],
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[upload/init] Error creant la sessió de pujada", err);
    return errorResponse("Error intern en iniciar la pujada", "INTERNAL_ERROR", 500);
  }
}
