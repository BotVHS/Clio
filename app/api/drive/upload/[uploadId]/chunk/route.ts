// PUT /api/drive/upload/<uploadId>/chunk?index=N — rep un tros (cos binari)
//
// El cos és application/octet-stream i s'escriu a disc en streaming (req.body),
// sense req.formData() ni carregar el tros sencer en memòria.
import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { expectedChunkSize, parseChunkIndex } from "@/lib/drive-upload";
import { getSessionForUser, isLocked, writeChunk } from "@/lib/drive-upload-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: { uploadId: string } };

export async function PUT(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;

  const meta = await getSessionForUser(params.uploadId, perm.session.user.id);
  if (!meta) return errorResponse("Sessió de pujada no trobada o caducada", "NOT_FOUND", 404);
  if (meta.completed) return errorResponse("La pujada ja s'ha completat", "CONFLICT", 409);
  if (await isLocked(meta.uploadId)) {
    return errorResponse("La pujada s'està completant o cancel·lant", "UPLOAD_BUSY", 409);
  }

  const index = parseChunkIndex(req.nextUrl.searchParams.get("index"), meta.totalChunks);
  if (index === null) return errorResponse("Índex de tros no vàlid", "VALIDATION_ERROR", 400);

  const expected = expectedChunkSize(index, meta.mida, meta.chunkSize);
  // Rebuig ràpid per Content-Length abans de llegir el cos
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

  const res = await writeChunk(meta, index, req.body);
  if (!res.ok) return errorResponse(res.error, res.code, res.status);

  return Response.json({ index, bytes: res.bytes });
}
