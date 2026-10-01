import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { canviGrupSchema, diaUtc, REGIDOR_INCLUDE, serialitzarRegidor, tancarTramActual } from "@/lib/municipi-grups-db";

type Params = { params: { slug: string; id: string } };

/** Canvi de grup o pas a no adscrit a partir d'una data; l'historial anterior es conserva. */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const parsed = canviGrupSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const data = diaUtc(d.data);
  const noAdscrit = !d.grupId && !!d.noAdscrit;

  const regidor = await prisma.municipiRegidor.findFirst({ where: { id: params.id, espaiId } });
  if (!regidor) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (d.grupId && !(await prisma.municipiGrup.count({ where: { id: d.grupId, espaiId } }))) {
    return errorResponse("Grup no vàlid", "VALIDATION_ERROR", 400);
  }
  const darrer = await prisma.municipiRegidorAdscripcio.findFirst({ where: { regidorId: regidor.id, fins: null }, orderBy: { desde: "desc" } });
  if (darrer?.desde && data <= darrer.desde) {
    return errorResponse("La data ha de ser posterior a l'últim canvi de grup (per corregir l'historial, edita'l)", "VALIDATION_ERROR", 400);
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tancarTramActual(tx, regidor, data);
    await tx.municipiRegidorAdscripcio.create({
      data: {
        regidorId: regidor.id,
        grupId: d.grupId,
        tipus: d.grupId ? "GRUP" : noAdscrit ? "NO_ADSCRIT" : "SENSE_GRUP",
        desde: data,
        notes: d.notes ?? null,
      },
    });
    return tx.municipiRegidor.update({
      where: { id: regidor.id },
      data: { grupId: d.grupId, noAdscrit, ...(d.grupId ? {} : { portaveu: false }) },
      include: REGIDOR_INCLUDE,
    });
  });

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_REGIDOR_CANVI_GRUP", resource: "MunicipiRegidor", resourceId: regidor.id,
    details: { espaiId, data: d.data, de: regidor.noAdscrit ? "NO_ADSCRIT" : regidor.grupId, a: noAdscrit ? "NO_ADSCRIT" : d.grupId },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(serialitzarRegidor(updated));
}
