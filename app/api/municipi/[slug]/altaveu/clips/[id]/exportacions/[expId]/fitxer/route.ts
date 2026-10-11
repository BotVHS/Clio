import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { FileNotFoundError, serveFile } from "@/lib/drive-preview";
import { esFormat, nomFitxerExport } from "@/lib/altaveu";
import { ID_RE, carregarConsistori, edicioDe } from "@/lib/altaveu-db";

type Params = { params: { slug: string; id: string; expId: string } };

export const dynamic = "force-dynamic";

/**
 * GET|HEAD /api/municipi/[slug]/altaveu/clips/[id]/exportacions/[expId]/fitxer
 *   (res)          MP4 inline amb Range (previsualització)
 *   ?descarrega=1  MP4 com a adjunt amb el nom «AAAA-MM-DD-regidor-ganxo-9x16.mp4»
 *                  (compta la descàrrega i queda a l'auditoria)
 *   ?poster=1      pòster JPEG de l'exportació
 */
export async function GET(req: NextRequest, { params }: Params): Promise<Response> {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "VIEW");
  if (!perm.ok) return perm.response;
  if (!ID_RE.test(params.id) || !ID_RE.test(params.expId)) return errorResponse("Exportació no trobada", "NOT_FOUND", 404);
  const exp = await prisma.municipiClipExport.findFirst({
    where: { id: params.expId, clipId: params.id, clip: { espaiId: perm.access.espai.id } },
    select: {
      id: true, estat: true, format: true, path: true, posterPath: true, edicio: true,
      clip: { select: { espaiId: true, titol: true, regidorId: true, ple: { select: { titol: true, dataPle: true } } } },
    },
  });
  if (!exp || exp.estat !== "COMPLETAT" || !exp.path) return errorResponse("Exportació no disponible", "NOT_FOUND", 404);

  const sp = req.nextUrl.searchParams;
  try {
    if (sp.get("poster") === "1") {
      if (!exp.posterPath) return errorResponse("Pòster no disponible", "NOT_FOUND", 404);
      return await serveFile(req, {
        absPath: resolvePhysicalPath(exp.posterPath), filename: `${exp.id}.jpg`, mime: "image/jpeg",
        disposition: "inline", etagSeed: `${exp.id}-poster`, cacheControl: "private, max-age=86400",
      });
    }
    const descarrega = sp.get("descarrega") === "1";
    let filename = `${exp.id}.mp4`;
    if (descarrega) {
      const regidor = exp.clip.regidorId ? (await carregarConsistori(exp.clip.espaiId)).regidors.get(exp.clip.regidorId)?.nom ?? null : null;
      const ganxo = edicioDe(exp.edicio)?.textos.find((t) => t.tipus === "ganxo" || t.tipus === "titol")?.text;
      filename = nomFitxerExport({
        data: exp.clip.ple.dataPle?.toISOString() ?? null,
        regidor,
        titol: ganxo || exp.clip.titol || exp.clip.ple.titol,
        format: esFormat(exp.format) ? exp.format : "9:16",
      });
    }
    const res = await serveFile(req, {
      absPath: resolvePhysicalPath(exp.path),
      filename,
      mime: "video/mp4",
      disposition: descarrega ? "attachment" : "inline",
      etagSeed: exp.id,
    });
    // Una descàrrega = la primera petició (no cada rang ni cada HEAD)
    if (descarrega && req.method === "GET" && !req.headers.get("range")) {
      await prisma.municipiClipExport.update({ where: { id: exp.id }, data: { descarregues: { increment: 1 } } }).catch(() => null);
      await audit({
        userId: perm.session.user.id, userEmail: perm.session.user.email,
        action: "MUNICIPI_ALTAVEU_EXPORT_DOWNLOAD", resource: "MunicipiClipExport", resourceId: exp.id,
        details: { espaiId: perm.access.espai.id, clipId: params.id, format: exp.format, fitxer: filename },
        outcome: "SUCCESS", severity: "INFO",
        ipAddress: getClientIp(req), userAgent: getUserAgent(req),
      });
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
