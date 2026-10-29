import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { auditMunicipi, campsCanviats } from "@/lib/municipi-audit";
import { NO_STORE, requireReunioApi } from "@/lib/municipi-reunions-access";
import { actualitzarParticipant, eliminarParticipant, respostaErrorReunio } from "@/lib/municipi-reunions-server";
import { participantInputSchema } from "@/lib/municipi-reunions";

type Params = { params: { slug: string; id: string; pid: string } };

const schema = participantInputSchema
  .omit({ tipus: true, regidorId: true, userId: true })
  .partial()
  .extend({ color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(), grupParlantsId: z.string().max(64).nullable().optional() });

export async function PATCH(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  try {
    const p = await actualitzarParticipant(r.access.espai.id, params.id, params.pid, parsed.data);
    await auditMunicipi(r, req, {
      action: "MUNICIPI_REUNIO_PARTICIPANT_UPDATE", resource: "MunicipiReunio", resourceId: params.id,
      details: { reunioId: params.id, origen: "APP", accio: "modificar", participantId: p.id, camps: campsCanviats(parsed.data) },
    });
    return NextResponse.json(p, { headers: NO_STORE });
  } catch (e) {
    return respostaErrorReunio(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  try {
    await eliminarParticipant(r.access.espai.id, params.id, params.pid);
    await auditMunicipi(r, req, {
      action: "MUNICIPI_REUNIO_PARTICIPANT_UPDATE", resource: "MunicipiReunio", resourceId: params.id,
      details: { reunioId: params.id, origen: "APP", accio: "eliminar", participantId: params.pid },
    });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    return respostaErrorReunio(e);
  }
}
