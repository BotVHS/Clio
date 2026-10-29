import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { auditMunicipi } from "@/lib/municipi-audit";
import { NO_STORE, requireReunioApi } from "@/lib/municipi-reunions-access";

type Params = { params: { slug: string; id: string } };

const schema = z.object({ informeId: z.string().max(64), index: z.number().int().min(0).max(200), verificat: z.boolean() });

/** Marca (o desmarca) una contradicció com a verificada per l'equip. */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT", [["reunions.confidencial", "VIEW"]]);
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  const inf = await prisma.municipiReunioInforme.findFirst({ where: { id: parsed.data.informeId, reunioId: params.id, tipus: "CONCLUSIONS" }, select: { id: true, verificacions: true } });
  if (!inf) return errorResponse("Informe no trobat", "NOT_FOUND", 404);
  const v = { ...((inf.verificacions as Record<string, { userId: string; at: string }> | null) ?? {}) };
  const k = String(parsed.data.index);
  if (parsed.data.verificat) v[k] = { userId: r.session.user.id, at: new Date().toISOString() };
  else delete v[k];
  await prisma.municipiReunioInforme.update({ where: { id: inf.id }, data: { verificacions: v as Prisma.InputJsonValue } });
  await auditMunicipi(r, req, {
    action: "MUNICIPI_REUNIO_CONCLUSIONS_VERIFICAR", resource: "MunicipiReunio", resourceId: params.id,
    details: { reunioId: params.id, informeId: inf.id, index: parsed.data.index, verificat: parsed.data.verificat, origen: "APP" },
  });
  return NextResponse.json({ verificacions: v }, { headers: NO_STORE });
}
