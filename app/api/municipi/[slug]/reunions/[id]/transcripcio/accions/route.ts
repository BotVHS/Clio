/** POST …/transcripcio/accions { accio: "cancellar" | "reintentar" | "regenerar-enllac" } → { ok, estat, enllacExpira? } */
import { NextRequest } from "next/server";
import { z } from "zod";
import { auditMunicipi } from "@/lib/municipi-audit";
import { requireReunioApi } from "@/lib/municipi-reunions-access";
import { accioTranscripcio } from "@/lib/municipi-reunions-pipeline";
import { errorNoStore, jsonNoStore, respostaError } from "@/lib/municipi-reunions-audio-api";

export const dynamic = "force-dynamic";

type Params = { params: { slug: string; id: string } };

const schema = z.object({ accio: z.enum(["cancellar", "reintentar", "regenerar-enllac"]) });

export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorNoStore("Acció no vàlida", "VALIDATION_ERROR", 400);
  try {
    const res = await accioTranscripcio(params.id, parsed.data.accio);
    await auditMunicipi(r, req, {
      action: parsed.data.accio === "reintentar" ? "MUNICIPI_REUNIO_TRANSCRIPCIO" : "MUNICIPI_REUNIO_TRANSCRIPCIO_ACCIO",
      resource: "MunicipiReunio", resourceId: params.id,
      details: { reunioId: params.id, origen: "APP", accio: parsed.data.accio },
    });
    return jsonNoStore({ ok: true, ...res });
  } catch (e) {
    return respostaError(e, "Error en l'acció de la transcripció");
  }
}
