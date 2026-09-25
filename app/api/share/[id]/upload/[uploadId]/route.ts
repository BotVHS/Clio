// GET    /api/share/[id]/upload/<uploadId> — estat de la sessió (trossos rebuts, per reprendre)
// DELETE /api/share/[id]/upload/<uploadId> — avorta la pujada i allibera la quota reservada
//
// La sessió només és visible per a la mateixa sol·licitud i la mateixa IP que la va crear.
// La resposta mai no inclou l'id del node creat (qui puja no hi té accés).
import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { isLocked, listReceivedChunks } from "@/lib/drive-upload-server";
import {
  abortFileRequestUpload,
  getFileRequestSession,
  guardRequest,
  loadAuthorizedShare,
} from "@/lib/drive-file-request-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; uploadId: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const { id, uploadId } = await params;
  const blocked = guardRequest(req, id, "control");
  if (blocked) return blocked;
  const res = await loadAuthorizedShare(req, id, "status");
  if (!res.ok) return res.response;

  const meta = await getFileRequestSession(req, res.value, uploadId);
  if (!meta) return errorResponse("Sessió de pujada no trobada", "NOT_FOUND", 404);

  return Response.json(
    {
      uploadId: meta.uploadId,
      nom: meta.nom,
      mida: meta.mida,
      chunkSize: meta.chunkSize,
      totalChunks: meta.totalChunks,
      received: meta.completed ? [] : await listReceivedChunks(meta),
      completing: await isLocked(meta.uploadId),
      // nodeId opac: l'uploadId (el client només el fa servir com a identificador)
      completed: meta.completed
        ? { nodeId: meta.uploadId, nom: meta.completed.nom, mida: meta.completed.mida }
        : null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { id, uploadId } = await params;
  return abortFileRequestUpload(req, id, uploadId);
}
