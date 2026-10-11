import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { FileNotFoundError, serveFile } from "@/lib/drive-preview";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import { esVisibleMarcaPlantilla } from "@/lib/altaveu/db";

export const dynamic = "force-dynamic";

type Params = { params: { id: string } };

/** GET|HEAD /api/altaveu/actius/[id]/fitxer — el fitxer de l'actiu (LUT .cube, font, Lottie) per a la previsualització. */
export async function GET(req: NextRequest, { params }: Params): Promise<Response> {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(params.id)) return errorResponse("Actiu no trobat", "NOT_FOUND", 404);
  const a = await prisma.videoActiu.findUnique({ where: { id: params.id } });
  if (!a || !esVisibleMarcaPlantilla(r.ctx, a) || !a.fitxerPath) return errorResponse("Actiu no trobat", "NOT_FOUND", 404);
  const nom = a.fitxerPath.split("/").pop() ?? "fitxer";
  try {
    return await serveFile(req, { absPath: resolvePhysicalPath(a.fitxerPath), filename: nom, mime: a.mime ?? "application/octet-stream", disposition: "inline", etagSeed: `${a.id}:${a.hash ?? a.updatedAt.toISOString()}` });
  } catch (err) {
    if (err instanceof FileNotFoundError) return errorResponse("El fitxer de l'actiu ja no és al servidor", "NOT_FOUND", 404);
    throw err;
  }
}

export async function HEAD(req: NextRequest, ctx: Params): Promise<Response> {
  return GET(req, ctx);
}
