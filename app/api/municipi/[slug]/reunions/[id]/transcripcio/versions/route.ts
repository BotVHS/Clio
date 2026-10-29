/** GET …/transcripcio/versions → { versioActual, versions: VersioTranscripcio[] } */
import { NextRequest } from "next/server";
import { requireReunioApi } from "@/lib/municipi-reunions-access";
import { llistarVersionsTranscripcio } from "@/lib/municipi-reunions-transcripcio";
import { jsonNoStore, respostaError } from "@/lib/municipi-reunions-audio-api";

export const dynamic = "force-dynamic";

type Params = { params: { slug: string; id: string } };

export async function GET(_req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "VIEW");
  if (!r.ok) return r.response;
  try {
    return jsonNoStore(await llistarVersionsTranscripcio(params.id));
  } catch (e) {
    return respostaError(e, "Error llegint l'historial de la transcripció");
  }
}
