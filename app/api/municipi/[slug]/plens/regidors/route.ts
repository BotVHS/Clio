import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { dadesRegidor, REGIDOR_INCLUDE, regidorSchema, serialitzarRegidor } from "@/lib/municipi-grups-db";

type Params = { params: { slug: string } };

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const parsed = regidorSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  if (parsed.data.grupId && !(await prisma.municipiGrup.count({ where: { id: parsed.data.grupId, espaiId } }))) {
    return errorResponse("Grup no vàlid", "VALIDATION_ERROR", 400);
  }
  if ((await prisma.municipiRegidor.count({ where: { espaiId } })) >= 300) return errorResponse("Massa regidors", "LIMIT", 400);

  if (parsed.data.substitueixId && !(await prisma.municipiRegidor.count({ where: { id: parsed.data.substitueixId, espaiId } }))) {
    return errorResponse("Regidor substituït no vàlid", "VALIDATION_ERROR", 400);
  }
  const regidor = await prisma.municipiRegidor.create({ data: { ...dadesRegidor(parsed.data), espaiId }, include: REGIDOR_INCLUDE });
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_REGIDOR_CREATE", resource: "MunicipiRegidor", resourceId: regidor.id,
    details: { espaiId, nom: regidor.nom }, outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(serialitzarRegidor(regidor), { status: 201 });
}
