import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { auditMunicipi, campsCanviats } from "@/lib/municipi-audit";
import { NO_STORE, requireReunioApi } from "@/lib/municipi-reunions-access";
import { actualitzarReunio, detallReunio, eliminarReunio, respostaErrorReunio } from "@/lib/municipi-reunions-server";
import { fitxaReunioParcialSchema } from "@/lib/municipi-reunions";

type Params = { params: { slug: string; id: string } };

export async function GET(_req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "VIEW");
  if (!r.ok) return r.response;
  const d = await detallReunio(r.access, r.session.user.id, params.id);
  if (!d) return errorResponse("Reunió no trobada", "NOT_FOUND", 404);
  return NextResponse.json(d, { headers: NO_STORE });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = fitxaReunioParcialSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  try {
    await actualitzarReunio(r.access.espai.id, params.id, parsed.data);
    await auditMunicipi(r, req, {
      action: "MUNICIPI_REUNIO_UPDATE", resource: "MunicipiReunio", resourceId: params.id,
      details: { reunioId: params.id, origen: "APP", camps: campsCanviats(parsed.data) },
    });
    return NextResponse.json(await detallReunio(r.access, r.session.user.id, params.id), { headers: NO_STORE });
  } catch (e) {
    return respostaErrorReunio(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT", [["reunions.eliminar", "EDIT"]]);
  if (!r.ok) return r.response;
  try {
    await eliminarReunio(r.access.espai.id, params.id);
    await auditMunicipi(r, req, { action: "MUNICIPI_REUNIO_DELETE", resource: "MunicipiReunio", resourceId: params.id, details: { reunioId: params.id, origen: "APP" }, severity: "WARN" });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    return respostaErrorReunio(e);
  }
}
