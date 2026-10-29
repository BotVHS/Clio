/** POST …/transcripcio/versions/[vid]/restaurar { versio? } → TranscripcioReunio (l'estat actual s'arxiva) */
import { NextRequest } from "next/server";
import { z } from "zod";
import { auditMunicipi } from "@/lib/municipi-audit";
import { requireReunioApi } from "@/lib/municipi-reunions-access";
import { carregarTranscripcioReunio, restaurarVersioTranscripcio } from "@/lib/municipi-reunions-transcripcio";
import { errorNoStore, jsonNoStore, respostaError } from "@/lib/municipi-reunions-audio-api";

export const dynamic = "force-dynamic";

type Params = { params: { slug: string; id: string; vid: string } };

const schema = z.object({ versio: z.number().int().min(0).optional() });

export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse((await req.json().catch(() => null)) ?? {});
  if (!parsed.success) return errorNoStore("Dades no vàlides", "VALIDATION_ERROR", 400);
  try {
    const res = await restaurarVersioTranscripcio(params.id, params.vid, r.session.user.id, parsed.data.versio);
    await auditMunicipi(r, req, {
      action: "MUNICIPI_REUNIO_TRANSCRIPCIO_RESTAURAR", resource: "MunicipiReunio", resourceId: params.id,
      details: { reunioId: params.id, origen: "APP", arxiuId: params.vid, versio: res.versio },
    });
    return jsonNoStore(await carregarTranscripcioReunio(params.id));
  } catch (e) {
    return respostaError(e, "Error restaurant la versió de la transcripció");
  }
}
