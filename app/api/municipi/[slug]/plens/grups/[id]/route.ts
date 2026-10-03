import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { grupSchema, serialitzarGrup } from "@/lib/municipi-grups-db";

type Params = { params: { slug: string; id: string } };

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "EDIT");
  if (!perm.ok) return perm.response;
  const grup = await prisma.municipiGrup.findFirst({ where: { id: params.id, espaiId: perm.access.espai.id }, select: { id: true } });
  if (!grup) return errorResponse("No trobat", "NOT_FOUND", 404);

  const parsed = grupSchema.partial().safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);

  // Només un «grup propi» per espai: en marcar-ne un, es desmarquen els altres
  const updated = await prisma.$transaction(async (tx) => {
    if (parsed.data.propi) await tx.municipiGrup.updateMany({ where: { espaiId: perm.access.espai.id, propi: true, NOT: { id: grup.id } }, data: { propi: false } });
    return tx.municipiGrup.update({ where: { id: grup.id }, data: parsed.data });
  });
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_GRUP_UPDATE", resource: "MunicipiGrup", resourceId: grup.id,
    details: { espaiId: perm.access.espai.id, camps: Object.keys(parsed.data) }, outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(serialitzarGrup(updated));
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens.eliminar", "EDIT");
  if (!perm.ok) return perm.response;
  const grup = await prisma.municipiGrup.findFirst({ where: { id: params.id, espaiId: perm.access.espai.id }, select: { id: true, nom: true } });
  if (!grup) return errorResponse("No trobat", "NOT_FOUND", 404);

  // Els regidors no s'esborren: queden sense grup (onDelete: SetNull)
  await prisma.municipiGrup.delete({ where: { id: grup.id } });
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_GRUP_DELETE", resource: "MunicipiGrup", resourceId: grup.id,
    details: { espaiId: perm.access.espai.id, nom: grup.nom }, outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
