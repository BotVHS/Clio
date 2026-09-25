// POST /api/share/[id]/upload/init — inicia una pujada anònima a una sol·licitud de fitxers
//
// Cos JSON: { nom, mida, mimetype?, chunkSize?, uploaderNom?, uploaderEmail? }
// Resposta: { uploadId, chunkSize, totalChunks, received: [] }
//
// Mateixes validacions que /api/drive/upload/init (nom, extensions bloquejades,
// mida, trossos) + límits de la sol·licitud (maxFitxers/maxBytes, comptant les
// pujades en curs), quota del propietari i espai de disc. La carpeta destí la
// decideix el servidor: mai el client (parentId/relativePath s'ignoren).
import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { validateInitInput } from "@/lib/drive-upload";
import {
  createUploadSession,
  maybeCleanupStaleSessions,
  resolveUploadTarget,
} from "@/lib/drive-upload-server";
import { parseUploaderInfo, uploadSubfolderName } from "@/lib/drive-file-request";
import {
  fileRequestPrecheck,
  guardRequest,
  loadAuthorizedShare,
  ownerAsSessionUser,
  reqInfo,
  sessionOwnerFor,
} from "@/lib/drive-file-request-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const blocked = guardRequest(req, id, "init");
  if (blocked) return blocked;

  const res = await loadAuthorizedShare(req, id, "init");
  if (!res.ok) return res.response;
  const share = res.value;

  maybeCleanupStaleSessions();

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  if (!body || typeof body !== "object") return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  const b = body as Record<string, unknown>;

  // Destí fixat pel servidor: es descarten parentId, esCompartit i relativePath del client
  const parsed = validateInitInput({ nom: b.nom, mida: b.mida, mimetype: b.mimetype, chunkSize: b.chunkSize });
  if (!parsed.ok) {
    await audit({
      action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode", resourceId: share.nodeId,
      details: { reason: "VALIDACIO", error: parsed.error, anonymous: true, via: "file-request", step: "init", shareId: share.id },
      outcome: "FAILURE", severity: "WARN", ...reqInfo(req),
    }).catch(() => null);
    return errorResponse(parsed.error, "VALIDATION_ERROR", parsed.status);
  }
  const input = parsed.value;

  const who = parseUploaderInfo(b.uploaderNom, b.uploaderEmail);
  if (!who.ok) return errorResponse(who.error, "VALIDATION_ERROR", 400);

  // Revalida la carpeta amb els permisos del propietari (paperera, tipus, canEdit)
  const owner = ownerAsSessionUser(share);
  const target = await resolveUploadTarget(owner, share.nodeId, false);
  if (!target.ok) return errorResponse("Enllaç no vàlid", "NOT_FOUND", 404);

  const subfolder = uploadSubfolderName(who.value.nom);
  try {
    const created = await createUploadSession(
      {
        userId: sessionOwnerFor(req, share),
        nom: input.nom,
        mimetype: input.mimetype,
        mida: input.mida,
        chunkSize: input.chunkSize,
        totalChunks: input.totalChunks,
        parentId: target.value.parentId,
        esCompartit: target.value.esCompartit,
        quotaUserId: target.value.quotaUserId,
        dirs: subfolder ? [subfolder] : [],
        fileRequest: { shareId: share.id, uploaderNom: who.value.nom, uploaderEmail: who.value.email },
      },
      {
        // Dins el bloqueig de creació de sessions: les pujades concurrents compten
        precheck: () => fileRequestPrecheck(share.id, input.mida),
      }
    );
    if (!created.ok) {
      await audit({
        action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode", resourceId: share.nodeId,
        details: {
          reason: created.code, anonymous: true, via: "file-request", step: "init", shareId: share.id,
          nom: input.nom, mida: input.mida,
        },
        outcome: "FAILURE", severity: "WARN", ...reqInfo(req),
      }).catch(() => null);
      // La quota és del propietari: no es revela el motiu exacte a l'anònim
      const msg = created.code === "QUOTA_EXCEEDED" ? "La carpeta de destí no té prou espai" : created.error;
      return errorResponse(msg, created.code, created.status);
    }

    await audit({
      action: "DRIVE_SHARE_ACCESS", resource: "DriveNode", resourceId: share.nodeId,
      details: {
        shareId: share.id, anonymous: true, via: "file-request", step: "init",
        uploadId: created.meta.uploadId, nom: input.nom, mida: input.mida,
        uploaderNom: who.value.nom, uploaderEmail: who.value.email, subcarpeta: subfolder,
      },
      outcome: "SUCCESS", severity: "INFO", ...reqInfo(req),
    }).catch(() => null);

    return Response.json(
      {
        uploadId: created.meta.uploadId,
        chunkSize: created.meta.chunkSize,
        totalChunks: created.meta.totalChunks,
        received: [],
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[share-upload/init] Error creant la sessió de pujada", err);
    return errorResponse("Error intern en iniciar la pujada", "INTERNAL_ERROR", 500);
  }
}
