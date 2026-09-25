// GET    /api/drive/upload/<uploadId> — estat de la sessió (trossos rebuts, per reprendre)
// DELETE /api/drive/upload/<uploadId> — avorta la pujada i allibera la quota reservada
import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import {
  acquireLock,
  destroySession,
  getSessionForUser,
  isLocked,
  listReceivedChunks,
  readSessionMeta,
  releaseLock,
} from "@/lib/drive-upload-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: { uploadId: string } };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;

  const meta = await getSessionForUser(params.uploadId, perm.session.user.id);
  if (!meta) return errorResponse("Sessió de pujada no trobada", "NOT_FOUND", 404);

  return Response.json({
    uploadId: meta.uploadId,
    nom: meta.nom,
    mida: meta.mida,
    chunkSize: meta.chunkSize,
    totalChunks: meta.totalChunks,
    received: meta.completed ? [] : await listReceivedChunks(meta),
    completing: await isLocked(meta.uploadId),
    completed: meta.completed ?? null,
  });
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;

  const meta = await getSessionForUser(params.uploadId, perm.session.user.id);
  // Idempotent: si ja no existeix, no és un error
  if (!meta) return new Response(null, { status: 204 });
  if (meta.completed) return errorResponse("La pujada ja s'ha completat", "CONFLICT", 409);

  if (!(await acquireLock(meta.uploadId))) {
    return errorResponse("La pujada s'està completant", "UPLOAD_BUSY", 409);
  }
  // Rellegir sota el bloqueig: un `complete` concurrent pot haver acabat entre
  // la lectura anterior i el lock; si no, s'alliberaria la quota d'un node creat.
  const fresh = await readSessionMeta(meta.uploadId);
  if (!fresh || fresh.completed) {
    await releaseLock(meta.uploadId).catch(() => null);
    if (!fresh) return new Response(null, { status: 204 });
    return errorResponse("La pujada ja s'ha completat", "CONFLICT", 409);
  }
  await destroySession(fresh, true);
  return new Response(null, { status: 204 });
}
