import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { dadesRegidor, REGIDOR_INCLUDE, regidorSchema, serialitzarRegidor } from "@/lib/municipi-grups-db";

type Params = { params: { slug: string; id: string } };

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const regidor = await prisma.municipiRegidor.findFirst({ where: { id: params.id, espaiId }, select: { id: true } });
  if (!regidor) return errorResponse("No trobat", "NOT_FOUND", 404);

  const parsed = regidorSchema.partial().safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  if (parsed.data.grupId && !(await prisma.municipiGrup.count({ where: { id: parsed.data.grupId, espaiId } }))) {
    return errorResponse("Grup no vàlid", "VALIDATION_ERROR", 400);
  }

  if (parsed.data.substitueixId) {
    if (parsed.data.substitueixId === regidor.id || !(await prisma.municipiRegidor.count({ where: { id: parsed.data.substitueixId, espaiId } }))) {
      return errorResponse("Regidor substituït no vàlid", "VALIDATION_ERROR", 400);
    }
  }
  const updated = await prisma.municipiRegidor.update({ where: { id: regidor.id }, data: dadesRegidor(parsed.data), include: REGIDOR_INCLUDE });
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_REGIDOR_UPDATE", resource: "MunicipiRegidor", resourceId: regidor.id,
    details: { espaiId, camps: Object.keys(parsed.data) }, outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(serialitzarRegidor(updated));
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens.eliminar", "EDIT");
  if (!perm.ok) return perm.response;
  const regidor = await prisma.municipiRegidor.findFirst({ where: { id: params.id, espaiId: perm.access.espai.id }, select: { id: true, nom: true } });
  if (!regidor) return errorResponse("No trobat", "NOT_FOUND", 404);

  // Les assignacions dels plens que hi apuntin queden com a "no identificat"
  await prisma.municipiRegidor.delete({ where: { id: regidor.id } });
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_REGIDOR_DELETE", resource: "MunicipiRegidor", resourceId: regidor.id,
    details: { espaiId: perm.access.espai.id, nom: regidor.nom }, outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
