import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { nomFitxerExport } from "@/lib/altaveu";
import { srtDe, vttDe } from "@/lib/altaveu-ass";
import { edicioDe, trobaClip } from "@/lib/altaveu-db";

type Params = { params: { slug: string; id: string } };

export const dynamic = "force-dynamic";

/**
 * GET /api/municipi/[slug]/altaveu/clips/[id]/subtitols?format=srt|vtt —
 * subtítols de l'edició ACTUAL del clip (temps de sortida).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "VIEW");
  if (!perm.ok) return perm.response;
  const clip = await trobaClip(perm.access.espai.id, params.id);
  const edicio = clip ? edicioDe(clip.edicio) : null;
  if (!clip || !edicio) return errorResponse("Clip no trobat", "NOT_FOUND", 404);

  const vtt = req.nextUrl.searchParams.get("format") === "vtt";
  const nom = nomFitxerExport({
    data: clip.ple.dataPle?.toISOString() ?? null,
    titol: edicio.textos.find((t) => t.tipus === "ganxo")?.text || clip.titol || clip.ple.titol,
    format: edicio.formatActiu,
  }).replace(/\.mp4$/, vtt ? ".vtt" : ".srt");

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_ALTAVEU_EXPORT_DOWNLOAD", resource: "MunicipiClip", resourceId: clip.id,
    details: { espaiId: perm.access.espai.id, subtitols: vtt ? "vtt" : "srt", edicioActual: true },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return new Response(vtt ? vttDe(edicio) : srtDe(edicio), {
    headers: {
      "Content-Type": vtt ? "text/vtt; charset=utf-8" : "application/x-subrip; charset=utf-8",
      "Content-Disposition": `${req.nextUrl.searchParams.get("inline") === "1" ? "inline" : "attachment"}; filename="${nom}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
