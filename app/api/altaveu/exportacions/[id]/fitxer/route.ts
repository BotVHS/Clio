import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { FileNotFoundError, serveFile } from "@/lib/drive-preview";
import { esFormat, nomFitxerExport } from "@/lib/altaveu/base";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { requireExport } from "@/lib/altaveu/render/exportacions";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/**
 * GET|HEAD /api/altaveu/exportacions/[id]/fitxer
 *   (res)          MP4 inline amb Range (reproducció a la UI)
 *   ?descarrega=1  MP4 com a adjunt amb el nom «AAAA-MM-DD-titol-9x16.mp4»
 *                  (compta la descàrrega i queda a l'auditoria)
 */
export async function GET(req: NextRequest, { params }: Params): Promise<Response> {
  const r = await requireExport(params.id, "VIEW");
  if (!r.ok) return r.response;
  const e = r.exp;
  if (e.estat !== "COMPLETAT" || !e.path) return errorResponse("Exportació no disponible", "NOT_FOUND", 404);
  const descarrega = req.nextUrl.searchParams.get("descarrega") === "1";
  const filename = descarrega
    ? nomFitxerExport({ data: r.projecte.ple?.dataPle?.toISOString() ?? e.createdAt.toISOString(), titol: r.projecte.titol, format: esFormat(e.format) ? e.format : "9:16" })
    : `${e.id}.mp4`;
  try {
    const res = await serveFile(req, { absPath: resolvePhysicalPath(e.path), filename, mime: "video/mp4", disposition: descarrega ? "attachment" : "inline", etagSeed: e.id });
    // Una descàrrega = la primera petició (no cada rang ni cada HEAD)
    if (descarrega && req.method === "GET" && !req.headers.get("range")) {
      await prisma.videoExport.update({ where: { id: e.id }, data: { descarregues: { increment: 1 } } }).catch(() => null);
      await audit(
        auditAltaveuParams(r.session, req, {
          action: "ALTAVEU_EXPORT_DOWNLOAD",
          resource: "VideoExport",
          resourceId: e.id,
          espaiId: r.projecte.espaiMunicipalId,
          details: { projecteId: e.projecteId, format: e.format, fitxer: filename },
        }),
      );
    }
    return res;
  } catch (err) {
    if (err instanceof FileNotFoundError) return errorResponse("El fitxer de l'exportació ja no és al servidor", "NOT_FOUND", 404);
    throw err;
  }
}

/** HEAD: mateixes capçaleres (mida, Accept-Ranges) sense cos. */
export async function HEAD(req: NextRequest, ctx: Params): Promise<Response> {
  return GET(req, ctx);
}
