import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { prisma } from "@/lib/prisma";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { FileNotFoundError, serveFile } from "@/lib/drive-preview";

type Params = { params: { slug: string; id: string } };

export const dynamic = "force-dynamic";

/**
 * GET|HEAD /api/municipi/[slug]/plens/[id]/video — còpia local (MP4) del vídeo
 * del ple, descarregada al Drive (lib/municipi-plens-videos.ts). Servida amb
 * Range (206): el <video> del visor en demana només els trossos que reprodueix.
 * Accés: membres del municipi amb el permís «plens» (el mateix que la transcripció).
 */
export async function GET(req: NextRequest, { params }: Params): Promise<Response> {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  if (!/^[a-z0-9]{10,40}$/i.test(params.id)) return errorResponse("Vídeo no trobat", "NOT_FOUND", 404);
  const ple = await prisma.municipiPle.findFirst({
    where: { id: params.id, espaiId: perm.access.espai.id },
    select: { videoPath: true, videoEstat: true },
  });
  if (!ple?.videoPath || ple.videoEstat !== "COMPLETAT") return errorResponse("Vídeo no descarregat", "NOT_FOUND", 404);
  try {
    return await serveFile(req, {
      absPath: resolvePhysicalPath(ple.videoPath),
      filename: ple.videoPath.split("/").pop() ?? "ple.mp4",
      mime: "video/mp4",
      disposition: "inline",
      etagSeed: `ple-${params.id}`,
    });
  } catch (err) {
    if (err instanceof FileNotFoundError) return errorResponse("El fitxer del vídeo ja no és al Drive", "NOT_FOUND", 404);
    throw err;
  }
}

/** HEAD: mateixes capçaleres (mida, Accept-Ranges) sense cos; serveFile ho gestiona. */
export async function HEAD(req: NextRequest, ctx: Params): Promise<Response> {
  return GET(req, ctx);
}
