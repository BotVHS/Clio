// POST /api/share/[id]/upload/<uploadId>/complete — munta el fitxer i crea el DriveNode
//
// Abans de crear el node es reserva atòmicament l'ús a la BD (usos + bytesRebuts
// contra maxFitxers/maxBytes); si la pujada no es pot completar, es desfà.
// El node es crea en nom del propietari de la carpeta (quota seva) i passa pel
// mateix circuit que qualsevol pujada: IA (amb zip-guard), indexació i hash.
// La resposta NO inclou l'id del node: qui puja no hi té accés.
import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { completeUploadSession, destroySession, readSessionMeta } from "@/lib/drive-upload-server";
import {
  claimUsage,
  getFileRequestSession,
  guardRequest,
  loadAuthorizedShare,
  ownerAsSessionUser,
  releaseUsage,
  reqInfo,
  withCompleteLock,
} from "@/lib/drive-file-request-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; uploadId: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  const { id, uploadId } = await params;
  const blocked = guardRequest(req, id, "control");
  if (blocked) return blocked;
  const res = await loadAuthorizedShare(req, id, "complete");
  if (!res.ok) return res.response;
  const share = res.value;

  const initial = await getFileRequestSession(req, share, uploadId);
  if (!initial) return errorResponse("Sessió de pujada no trobada o caducada", "NOT_FOUND", 404);
  const info = reqInfo(req);

  return withCompleteLock(initial.uploadId, async () => {
    // Rellegir dins el bloqueig: un `complete` anterior pot haver acabat
    const meta = await readSessionMeta(initial.uploadId);
    if (!meta || meta.userId !== initial.userId) {
      return errorResponse("Sessió de pujada no trobada o caducada", "NOT_FOUND", 404);
    }
    const ok = (nom: string, mida: string) =>
      Response.json(
        { uploaded: [{ id: meta.uploadId, nom, mida }], errors: [] },
        { status: 201, headers: { "Cache-Control": "no-store" } }
      );
    if (meta.completed) return ok(meta.completed.nom, meta.completed.mida);

    const mida = BigInt(meta.mida);
    if (!(await claimUsage(share.id, mida))) {
      // Límit superat entre l'inici i el final (o enllaç caducat): s'allibera la quota
      await destroySession(meta, true).catch(() => null);
      await audit({
        action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode", resourceId: share.nodeId,
        details: {
          reason: "LIMIT_SOL_LICITUD", anonymous: true, via: "file-request", step: "complete",
          shareId: share.id, uploadId: meta.uploadId, nom: meta.nom, mida: meta.mida,
        },
        outcome: "FAILURE", severity: "WARN", ...info,
      }).catch(() => null);
      return errorResponse("S'ha arribat al límit d'aquesta sol·licitud", "FILE_REQUEST_LIMIT", 413);
    }

    const done = await completeUploadSession(meta, ownerAsSessionUser(share), info);
    if (!done.ok) {
      await releaseUsage(share.id, mida).catch((err) =>
        console.error("[share-upload/complete] No s'ha pogut desfer la reserva d'ús", share.id, err)
      );
      await audit({
        action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode", resourceId: share.nodeId,
        details: {
          reason: done.code, anonymous: true, via: "file-request", step: "complete",
          shareId: share.id, uploadId: meta.uploadId,
        },
        outcome: "FAILURE", severity: "WARN", ...info,
      }).catch(() => null);
      const body: Record<string, unknown> = { error: done.error, code: done.code };
      if ("missing" in done && done.missing) body.missing = done.missing;
      return Response.json(body, { status: done.status });
    }

    // Traça completa: qui (nom/email declarats + IP), què i on. Sense userId (l'actor
    // és anònim); el propietari de destí queda a `ownerId` per poder-ho filtrar.
    await audit({
      action: "DRIVE_FILE_UPLOAD",
      resource: "DriveNode",
      resourceId: done.node.nodeId,
      details: {
        count: 1,
        parentId: done.node.parentId,
        mida: done.node.mida,
        chunked: true,
        via: "file-request",
        anonymous: true,
        shareId: share.id,
        ownerId: share.owner.id,
        requestNodeId: share.nodeId,
        uploadId: meta.uploadId,
        uploaderNom: meta.fileRequest?.uploaderNom ?? null,
        uploaderEmail: meta.fileRequest?.uploaderEmail ?? null,
      },
      outcome: "SUCCESS",
      severity: "INFO",
      ...info,
    }).catch(() => null);

    return ok(done.node.nom, done.node.mida);
  });
}
