import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { auditMunicipi } from "@/lib/municipi-audit";
import { NO_STORE, requireReunioApi } from "@/lib/municipi-reunions-access";
import { desarGrups, respostaErrorReunio } from "@/lib/municipi-reunions-server";
import { grupsParlantsInputSchema } from "@/lib/municipi-reunions";

type Params = { params: { slug: string; id: string } };

export async function PUT(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = grupsParlantsInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  try {
    const grups = await desarGrups(params.id, parsed.data);
    await auditMunicipi(r, req, {
      action: "MUNICIPI_REUNIO_GRUPS_UPDATE", resource: "MunicipiReunio", resourceId: params.id,
      details: { reunioId: params.id, origen: "APP", grups: grups.length, assignats: Object.values(parsed.data.assignacio).filter(Boolean).length },
    });
    return NextResponse.json({ grups }, { headers: NO_STORE });
  } catch (e) {
    return respostaErrorReunio(e);
  }
}
