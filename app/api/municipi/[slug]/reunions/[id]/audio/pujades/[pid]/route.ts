/**
 * Pujada d'àudio per parts:
 *   GET    → estat (parts rebudes i les que falten, per reprendre)
 *   PUT    ?index=n — cos binari de la part n (8 MB; l'última, la resta) → { rebudes, parts }
 *   DELETE → avorta la pujada
 */
import { NextRequest } from "next/server";
import { requireReunioApi } from "@/lib/municipi-reunions-access";
import { avortarPujadaAudio, escriurePart, estatPujadaAudio } from "@/lib/municipi-reunions-pujades";
import { errorNoStore, jsonNoStore, respostaError } from "@/lib/municipi-reunions-audio-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: { slug: string; id: string; pid: string } };

export async function GET(_req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  try {
    return jsonNoStore(await estatPujadaAudio(r.access.espai.id, params.id, params.pid, r.session.user.id));
  } catch (e) {
    return respostaError(e, "Error llegint la pujada d'àudio");
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const index = Number(req.nextUrl.searchParams.get("index"));
  if (!Number.isInteger(index) || index < 0) return errorNoStore("Índex de part no vàlid", "VALIDATION_ERROR", 400);
  if (!req.body) return errorNoStore("Part buida", "VALIDATION_ERROR", 400);
  try {
    const res = await escriurePart({ espaiId: r.access.espai.id, reunioId: params.id, pujadaId: params.pid, userId: r.session.user.id, index, cos: req.body });
    return jsonNoStore(res);
  } catch (e) {
    return respostaError(e, "Error rebent una part de l'àudio");
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  try {
    await avortarPujadaAudio(r.access.espai.id, params.id, params.pid, r.session.user.id);
    return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return respostaError(e, "Error avortant la pujada d'àudio");
  }
}
