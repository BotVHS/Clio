import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { auditMunicipi } from "@/lib/municipi-audit";
import { NO_STORE, requireReunioApi } from "@/lib/municipi-reunions-access";
import { afegirParticipant, ordenarParticipants, respostaErrorReunio } from "@/lib/municipi-reunions-server";
import { participantInputSchema } from "@/lib/municipi-reunions";

type Params = { params: { slug: string; id: string } };

export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = participantInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  try {
    const p = await afegirParticipant(r.access.espai.id, params.id, parsed.data);
    await auditMunicipi(r, req, {
      action: "MUNICIPI_REUNIO_PARTICIPANT_UPDATE", resource: "MunicipiReunio", resourceId: params.id,
      details: { reunioId: params.id, origen: "APP", accio: "afegir", tipus: p.tipus, participantId: p.id },
    });
    return NextResponse.json(p, { status: 201, headers: NO_STORE });
  } catch (e) {
    return respostaErrorReunio(e);
  }
}

/** Ordre dels participants: { ids: [...] } */
export async function PUT(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = z.object({ ids: z.array(z.string().max(64)).max(60) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  await ordenarParticipants(params.id, parsed.data.ids);
  await auditMunicipi(r, req, { action: "MUNICIPI_REUNIO_PARTICIPANT_UPDATE", resource: "MunicipiReunio", resourceId: params.id, details: { reunioId: params.id, origen: "APP", accio: "ordenar", n: parsed.data.ids.length } });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
