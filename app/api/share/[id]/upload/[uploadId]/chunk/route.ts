// PUT /api/share/[id]/upload/<uploadId>/chunk?index=N — rep un tros (cos binari)
//
// Mateix contracte que /api/drive/upload/<uploadId>/chunk: streaming directe a
// disc, mida exacta per tros. A cada tros es revalida l'enllaç (revocació,
// caducitat, contrasenya) i que la sessió és d'aquesta sol·licitud i IP.
import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { expectedChunkSize, parseChunkIndex } from "@/lib/drive-upload";
import { isLocked, writeChunk } from "@/lib/drive-upload-server";
import { getFileRequestSession, guardRequest, loadAuthorizedShare } from "@/lib/drive-file-request-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; uploadId: string }> };

export async function PUT(req: NextRequest, { params }: Ctx) {
  const { id, uploadId } = await params;
  const blocked = guardRequest(req, id, "chunk");
  if (blocked) return blocked;
  const res = await loadAuthorizedShare(req, id, "chunk");
  if (!res.ok) return res.response;

  const meta = await getFileRequestSession(req, res.value, uploadId);
  if (!meta) return errorResponse("Sessió de pujada no trobada o caducada", "NOT_FOUND", 404);
  if (meta.completed) return errorResponse("La pujada ja s'ha completat", "CONFLICT", 409);
  if (await isLocked(meta.uploadId)) {
    return errorResponse("La pujada s'està completant o cancel·lant", "UPLOAD_BUSY", 409);
  }

  const index = parseChunkIndex(req.nextUrl.searchParams.get("index"), meta.totalChunks);
  if (index === null) return errorResponse("Índex de tros no vàlid", "VALIDATION_ERROR", 400);

  const expected = expectedChunkSize(index, meta.mida, meta.chunkSize);
  const cl = req.headers.get("content-length");
  if (cl !== null) {
    const n = Number(cl);
    if (!Number.isSafeInteger(n) || n !== expected) {
      return errorResponse(
        `Mida de tros incorrecta (rebuts ${cl}, esperats ${expected} bytes)`,
        n > expected ? "CHUNK_TOO_LARGE" : "CHUNK_SIZE_MISMATCH",
        n > expected ? 413 : 400
      );
    }
  }
  if (!req.body) return errorResponse("Cos buit", "VALIDATION_ERROR", 400);

  const out = await writeChunk(meta, index, req.body);
  if (!out.ok) return errorResponse(out.error, out.code, out.status);
  return Response.json({ index, bytes: out.bytes });
}
