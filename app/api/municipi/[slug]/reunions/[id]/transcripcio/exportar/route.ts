/** GET …/transcripcio/exportar?format=txt|srt — descàrrega amb els noms dels participants. */
import { NextRequest } from "next/server";
import { auditMunicipi } from "@/lib/municipi-audit";
import { NO_STORE, requireReunioApi } from "@/lib/municipi-reunions-access";
import { exportarTranscripcio } from "@/lib/municipi-reunions-transcripcio";
import { errorNoStore, respostaError } from "@/lib/municipi-reunions-audio-api";

export const dynamic = "force-dynamic";

type Params = { params: { slug: string; id: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "VIEW");
  if (!r.ok) return r.response;
  const format = req.nextUrl.searchParams.get("format") === "srt" ? "srt" : "txt";
  try {
    const res = await exportarTranscripcio(params.id, format);
    if (!res) return errorNoStore("Aquesta reunió encara no té transcripció", "NOT_FOUND", 404);
    await auditMunicipi(r, req, {
      action: "MUNICIPI_REUNIO_TRANSCRIPCIO_EXPORT", resource: "MunicipiReunio", resourceId: params.id,
      details: { reunioId: params.id, origen: "APP", format, segments: res.segments },
    });
    return new Response(res.text, {
      headers: {
        "Content-Type": format === "srt" ? "application/x-subrip; charset=utf-8" : "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="reunio-transcripcio.${format}"`,
        ...NO_STORE,
      },
    });
  } catch (e) {
    return respostaError(e, "Error exportant la transcripció");
  }
}
