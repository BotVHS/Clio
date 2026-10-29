import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { auditMunicipi } from "@/lib/municipi-audit";
import { NO_STORE, potGestionarAcces, requireReunioApi } from "@/lib/municipi-reunions-access";
import { desarAcces, llegirAcces } from "@/lib/municipi-reunions-server";
import { VISIBILITATS } from "@/lib/municipi-reunions";

type Params = { params: { slug: string; id: string } };

export async function GET(_req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "VIEW");
  if (!r.ok) return r.response;
  const a = await llegirAcces(r.access.espai.id, params.id);
  return NextResponse.json({ ...a, potGestionar: potGestionarAcces(r.access, r.session.user.id, r.reunio, r.nivell) }, { headers: NO_STORE });
}

const schema = z.object({
  visibilitat: z.enum(VISIBILITATS),
  membres: z.array(z.object({ membreId: z.string().max(64), nivell: z.enum(["VIEW", "EDIT"]) })).max(200).default([]),
});

export async function PUT(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  if (!potGestionarAcces(r.access, r.session.user.id, r.reunio, r.nivell)) return errorResponse("Només l'autor o qui supervisa les reunions pot canviar l'accés", "FORBIDDEN", 403);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  const res = await desarAcces(r.access.espai.id, params.id, parsed.data);
  await auditMunicipi(r, req, {
    action: "MUNICIPI_REUNIO_ACCES_UPDATE", resource: "MunicipiReunio", resourceId: params.id,
    details: { reunioId: params.id, origen: "APP", visibilitat: parsed.data.visibilitat, membres: res.membres },
  });
  return NextResponse.json({ ok: true, ...res }, { headers: NO_STORE });
}
