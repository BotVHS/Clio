import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { auditMunicipi, campsCanviats } from "@/lib/municipi-audit";
import { respostaFitxer } from "@/lib/municipi-mocions-access";
import { NO_STORE, requireReunioApi } from "@/lib/municipi-reunions-access";
import { actualitzarRecurs, eliminarRecurs, fitxerRecurs, respostaErrorReunio } from "@/lib/municipi-reunions-server";
import { FASES_RECURS } from "@/lib/municipi-reunions";

type Params = { params: { slug: string; id: string; rid: string } };

/** Descàrrega del fitxer original o, amb ?text=1, el text extret o copiat. */
export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "VIEW");
  if (!r.ok) return r.response;
  if (req.nextUrl.searchParams.get("text") === "1") {
    const rec = await prisma.municipiReunioRecurs.findFirst({ where: { id: params.rid, reunioId: params.id }, select: { id: true, nom: true, text: true, tipus: true } });
    if (!rec) return errorResponse("Recurs no trobat", "NOT_FOUND", 404);
    return NextResponse.json(rec, { headers: NO_STORE });
  }
  const f = await fitxerRecurs(params.id, params.rid);
  if (!f) return errorResponse("Aquest recurs no té fitxer original", "NOT_FOUND", 404);
  await auditMunicipi(r, req, { action: "MUNICIPI_REUNIO_RECURS_DOWNLOAD", resource: "MunicipiReunio", resourceId: params.id, details: { reunioId: params.id, recursId: params.rid, origen: "APP" } });
  return respostaFitxer(req, f);
}

const schema = z.object({
  nom: z.string().trim().min(1).max(200).optional(),
  descripcio: z.string().trim().max(2000).nullable().optional(),
  incloure: z.boolean().optional(),
  fase: z.enum(FASES_RECURS).optional(),
  ordre: z.number().int().min(0).max(10_000).optional(),
});

export async function PATCH(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  try {
    const rec = await actualitzarRecurs(params.id, params.rid, parsed.data);
    await auditMunicipi(r, req, { action: "MUNICIPI_REUNIO_RECURS_UPDATE", resource: "MunicipiReunio", resourceId: params.id, details: { reunioId: params.id, recursId: params.rid, origen: "APP", camps: campsCanviats(parsed.data) } });
    return NextResponse.json(rec, { headers: NO_STORE });
  } catch (e) {
    return respostaErrorReunio(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  try {
    await eliminarRecurs(params.id, params.rid);
    await auditMunicipi(r, req, { action: "MUNICIPI_REUNIO_RECURS_DELETE", resource: "MunicipiReunio", resourceId: params.id, details: { reunioId: params.id, recursId: params.rid, origen: "APP" } });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    return respostaErrorReunio(e);
  }
}
