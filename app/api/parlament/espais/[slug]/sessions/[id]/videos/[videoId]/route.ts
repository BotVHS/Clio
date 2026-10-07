import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { potSobreOrgan, requireParlamentApi } from "@/lib/parlament-espai-access";
import { prisma } from "@/lib/prisma";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { FileNotFoundError, serveFile } from "@/lib/drive-preview";

type Params = { params: { slug: string; id: string; videoId: string } };

export const dynamic = "force-dynamic";

/**
 * GET|HEAD /api/parlament/espais/[slug]/sessions/[id]/videos/[videoId] — còpia
 * local (MP4) d'un vídeo de la sessió, descarregada al Drive
 * (lib/parlament-videos-descarrega.ts). Servida amb Range (206): el <video>
 * del visor en demana només els trossos que reprodueix o on salta, sense
 * carregar el fitxer sencer. Ple: permís «plens»; la resta: «comissions».
 */
export async function GET(req: NextRequest, { params }: Params): Promise<Response> {
  const perm = await requireParlamentApi(params.slug, ["plens.veure", "comissions.veure"]);
  if (!perm.ok) return perm.response;
  if (!/^[a-z0-9]{10,40}$/i.test(params.id) || !/^[a-z0-9]{10,40}$/i.test(params.videoId)) return errorResponse("Vídeo no trobat", "NOT_FOUND", 404);
  const v = await prisma.parlamentSessioVideo.findFirst({
    where: { id: params.videoId, sessioId: params.id, espaiId: perm.access.espai.id },
    select: { fitxerPath: true, fitxerEstat: true, titol: true, sessio: { select: { organCodi: true } } },
  });
  if (!v?.fitxerPath || v.fitxerEstat !== "COMPLETAT" || !v.sessio) return errorResponse("Vídeo no descarregat", "NOT_FOUND", 404);
  const organ = v.sessio.organCodi;
  if (!potSobreOrgan(perm.access, [organ === "46" ? "plens.veure" : "comissions.veure"], [organ])) return errorResponse("Sense permís", "FORBIDDEN", 403);
  try {
    return await serveFile(req, {
      absPath: resolvePhysicalPath(v.fitxerPath),
      filename: v.fitxerPath.split("/").pop() ?? "video.mp4",
      mime: "video/mp4",
      disposition: "inline",
      etagSeed: params.videoId,
    });
  } catch (err) {
    if (err instanceof FileNotFoundError) return errorResponse("El fitxer del vídeo ja no és al Drive", "NOT_FOUND", 404);
    throw err;
  }
}

/** HEAD: mateixes capçaleres (mida, Accept-Ranges) sense cos; serveFile ho gestiona. */
export async function HEAD(req: NextRequest, ctx: Params): Promise<Response> {
  const perm = await requireParlamentApi(ctx.params.slug, ["plens.veure", "comissions.veure"]);
  if (!perm.ok) return perm.response;
  return GET(req, ctx);
}
