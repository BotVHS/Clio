import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { adscripcionsSchema, diaUtc, REGIDOR_INCLUDE, serialitzarRegidor } from "@/lib/municipi-grups-db";

type Params = { params: { slug: string; id: string } };

/** Correcció manual de tot l'historial de grups d'un regidor (substitueix els trams). */
export async function PUT(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const regidor = await prisma.municipiRegidor.findFirst({ where: { id: params.id, espaiId }, select: { id: true } });
  if (!regidor) return errorResponse("No trobat", "NOT_FOUND", 404);
  const parsed = adscripcionsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);

  const trams = parsed.data.adscripcions
    .map((a) => ({
      ...a,
      grupId: a.tipus === "GRUP" ? a.grupId : null,
      desdeD: a.desde ? diaUtc(a.desde) : null,
      finsD: a.fins ? diaUtc(a.fins) : null,
    }))
    .sort((a, b) => (a.desdeD?.getTime() ?? -Infinity) - (b.desdeD?.getTime() ?? -Infinity));

  for (let i = 0; i < trams.length; i++) {
    const t = trams[i];
    if (t.tipus === "GRUP" && !t.grupId) return errorResponse("Cada tram de grup ha de tenir un grup", "VALIDATION_ERROR", 400);
    if (t.desdeD && t.finsD && t.finsD <= t.desdeD) return errorResponse("Un tram acaba abans de començar", "VALIDATION_ERROR", 400);
    const seg = trams[i + 1];
    if (seg && (!t.finsD || (seg.desdeD && seg.desdeD < t.finsD))) return errorResponse("Els trams de l'historial es solapen", "VALIDATION_ERROR", 400);
  }
  const grupIds = Array.from(new Set(trams.map((t) => t.grupId).filter((g): g is string => !!g)));
  if (grupIds.length && (await prisma.municipiGrup.count({ where: { espaiId, id: { in: grupIds } } })) !== grupIds.length) {
    return errorResponse("Grup no vàlid", "VALIDATION_ERROR", 400);
  }

  // La situació actual és la del tram que inclou avui (o l'últim)
  const ara = Date.now();
  const actual = trams.find((t) => (!t.desdeD || t.desdeD.getTime() <= ara) && (!t.finsD || t.finsD.getTime() > ara)) ?? trams[trams.length - 1];

  const updated = await prisma.$transaction(async (tx) => {
    await tx.municipiRegidorAdscripcio.deleteMany({ where: { regidorId: regidor.id } });
    if (trams.length) {
      await tx.municipiRegidorAdscripcio.createMany({
        data: trams.map((t) => ({ regidorId: regidor.id, grupId: t.grupId, tipus: t.tipus, desde: t.desdeD, fins: t.finsD, notes: t.notes ?? null })),
      });
    }
    return tx.municipiRegidor.update({
      where: { id: regidor.id },
      data: actual ? { grupId: actual.grupId, noAdscrit: actual.tipus === "NO_ADSCRIT" } : {},
      include: REGIDOR_INCLUDE,
    });
  });

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_REGIDOR_UPDATE", resource: "MunicipiRegidor", resourceId: regidor.id,
    details: { espaiId, historial: trams.length }, outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(serialitzarRegidor(updated));
}
