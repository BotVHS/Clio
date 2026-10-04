import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi, campsCanviats, canvisConfig } from "@/lib/municipi-audit";
import { potRevisarAnalisis } from "@/lib/municipi-plens-ia-access";
import { COMPROMIS_INCLUDE, serialitzarCompromis } from "@/lib/municipi-plens-ia-server";
import { ESTAT_COMPROMIS } from "@/lib/municipi-plens-ia";

const schema = z.object({
  estat: z.enum(ESTAT_COMPROMIS).optional(),
  nota: z.string().trim().max(2000).optional(),
  dataPrevista: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

/** Verificació manual d'un compromís (canvi d'estat amb nota, o data prevista). */
export async function PATCH(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  if (!potRevisarAnalisis(perm.access)) {
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_COMPROMIS_UPDATE", resource: "MunicipiCompromis", resourceId: params.id,
      details: { reason: "PERMISSION" }, outcome: "FAILURE",
    });
    return errorResponse("No tens permís per actualitzar compromisos", "FORBIDDEN", 403);
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const k = await prisma.municipiCompromis.findFirst({ where: { id: params.id, espaiId: perm.access.espai.id } });
  if (!k) return errorResponse("No trobat", "NOT_FOUND", 404);
  const d = parsed.data;
  if (d.estat && d.estat !== k.estat && !d.nota) return errorResponse("Afegeix una nota que justifiqui el canvi d'estat", "VALIDATION_ERROR", 400);

  const seguiment = Array.isArray(k.seguiment) ? (k.seguiment as unknown[]) : [];
  if (d.estat || d.nota) {
    seguiment.push({ data: new Date().toISOString(), estat: d.estat ?? k.estat, nota: d.nota ?? "", origen: "MANUAL", autor: perm.session.user.name ?? perm.session.user.email });
  }
  const updated = await prisma.municipiCompromis.update({
    where: { id: k.id },
    data: {
      ...(d.estat ? { estat: d.estat } : {}),
      ...(d.dataPrevista !== undefined ? { dataPrevista: d.dataPrevista ? new Date(`${d.dataPrevista}T12:00:00Z`) : null } : {}),
      seguiment: seguiment as Prisma.InputJsonValue,
    },
    include: COMPROMIS_INCLUDE,
  });
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_COMPROMIS_UPDATE", resource: "MunicipiCompromis", resourceId: k.id,
    details: { camps: campsCanviats(d), canvis: canvisConfig({ estat: k.estat }, { estat: d.estat }, ["estat"]), ambNota: !!d.nota },
  });
  return NextResponse.json(serialitzarCompromis(updated));
}
