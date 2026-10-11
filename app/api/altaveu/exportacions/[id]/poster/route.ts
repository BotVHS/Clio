import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { FileNotFoundError, serveFile } from "@/lib/drive-preview";
import { requireExport } from "@/lib/altaveu/render/exportacions";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/** GET|HEAD /api/altaveu/exportacions/[id]/poster — pòster JPEG de l'exportació. */
export async function GET(req: NextRequest, { params }: Params): Promise<Response> {
  const r = await requireExport(params.id, "VIEW");
  if (!r.ok) return r.response;
  if (!r.exp.posterPath) return errorResponse("Pòster no disponible", "NOT_FOUND", 404);
  try {
    return await serveFile(req, { absPath: resolvePhysicalPath(r.exp.posterPath), filename: `${r.exp.id}.jpg`, mime: "image/jpeg", disposition: "inline", etagSeed: `${r.exp.id}-poster`, cacheControl: "private, max-age=86400" });
  } catch (err) {
    if (err instanceof FileNotFoundError) return errorResponse("Pòster no disponible", "NOT_FOUND", 404);
    throw err;
  }
}

export async function HEAD(req: NextRequest, ctx: Params): Promise<Response> {
  return GET(req, ctx);
}
