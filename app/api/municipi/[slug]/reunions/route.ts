import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { NO_STORE } from "@/lib/municipi-reunions-access";
import { crearReunio, llistarReunions, respostaErrorReunio } from "@/lib/municipi-reunions-server";
import { fitxaReunioSchema, participantInputSchema, VISIBILITATS } from "@/lib/municipi-reunions";

type Params = { params: { slug: string } };

const dataQ = (v: string | null) => (v && !isNaN(Date.parse(v)) ? new Date(v) : null);

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "reunions", "VIEW");
  if (!perm.ok) return perm.response;
  const sp = req.nextUrl.searchParams;
  const items = await llistarReunions(perm.access, perm.session.user.id, {
    q: sp.get("q"), estat: sp.get("estat"), tipus: sp.get("tipus"), desde: dataQ(sp.get("desde")), fins: dataQ(sp.get("fins")), regidorId: sp.get("regidorId"),
  });
  return NextResponse.json({ items }, { headers: NO_STORE });
}

const crearSchema = fitxaReunioSchema.extend({
  visibilitat: z.enum(VISIBILITATS).optional(),
  participants: z.array(participantInputSchema).max(60).optional(),
});

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "reunions", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = crearSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  try {
    const r = await crearReunio(perm.access, perm.session.user.id, parsed.data);
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_REUNIO_CREATE", resource: "MunicipiReunio", resourceId: r.id,
      details: { reunioId: r.id, origen: "APP", participants: r.participants.length, temes: parsed.data.temes?.length ?? 0, visibilitat: parsed.data.visibilitat ?? "EQUIP" },
    });
    return NextResponse.json(r, { status: 201, headers: NO_STORE });
  } catch (e) {
    return respostaErrorReunio(e);
  }
}
