import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { esFormat, nomFitxerExport } from "@/lib/altaveu";
import { srtDe, vttDe } from "@/lib/altaveu-ass";
import { ID_RE, edicioDe } from "@/lib/altaveu-db";

type Params = { params: { slug: string; id: string; expId: string } };

export const dynamic = "force-dynamic";

/**
 * GET /api/municipi/[slug]/altaveu/clips/[id]/exportacions/[expId]/srt[?format=vtt]
 * Subtítols tancats de l'edició amb què es va renderitzar l'exportació (temps de sortida).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "VIEW");
  if (!perm.ok) return perm.response;
  if (!ID_RE.test(params.id) || !ID_RE.test(params.expId)) return errorResponse("Exportació no trobada", "NOT_FOUND", 404);
  const exp = await prisma.municipiClipExport.findFirst({
    where: { id: params.expId, clipId: params.id, clip: { espaiId: perm.access.espai.id } },
    select: { id: true, format: true, edicio: true, clip: { select: { titol: true, ple: { select: { titol: true, dataPle: true } } } } },
  });
  const edicio = exp ? edicioDe(exp.edicio) : null;
  if (!exp || !edicio) return errorResponse("Exportació no trobada", "NOT_FOUND", 404);

  const vtt = req.nextUrl.searchParams.get("format") === "vtt";
  const base = nomFitxerExport({
    data: exp.clip.ple.dataPle?.toISOString() ?? null,
    titol: edicio.textos.find((t) => t.tipus === "ganxo")?.text || exp.clip.titol || exp.clip.ple.titol,
    format: esFormat(exp.format) ? exp.format : "9:16",
  }).replace(/\.mp4$/, vtt ? ".vtt" : ".srt");

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_ALTAVEU_EXPORT_DOWNLOAD", resource: "MunicipiClipExport", resourceId: exp.id,
    details: { espaiId: perm.access.espai.id, clipId: params.id, subtitols: vtt ? "vtt" : "srt" },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return new Response(vtt ? vttDe(edicio) : srtDe(edicio), {
    headers: {
      "Content-Type": vtt ? "text/vtt; charset=utf-8" : "application/x-subrip; charset=utf-8",
      "Content-Disposition": `attachment; filename="${base}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
