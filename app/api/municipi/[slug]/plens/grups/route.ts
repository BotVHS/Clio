import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { grupSchema, serialitzarGrup, serialitzarRegidor } from "@/lib/municipi-grups-db";
import type { GrupsResponse } from "@/lib/municipi-grups";

type Params = { params: { slug: string } };

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const [grups, regidors] = await Promise.all([
    prisma.municipiGrup.findMany({ where: { espaiId }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] }),
    prisma.municipiRegidor.findMany({ where: { espaiId }, include: { adscripcions: true }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] }),
  ]);
  const body: GrupsResponse = { grups: grups.map(serialitzarGrup), regidors: regidors.map(serialitzarRegidor) };
  return NextResponse.json(body);
}

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const parsed = grupSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  if ((await prisma.municipiGrup.count({ where: { espaiId } })) >= 50) return errorResponse("Massa grups", "LIMIT", 400);

  // Només un «grup propi» per espai
  const grup = await prisma.$transaction(async (tx) => {
    if (parsed.data.propi) await tx.municipiGrup.updateMany({ where: { espaiId, propi: true }, data: { propi: false } });
    return tx.municipiGrup.create({ data: { ...parsed.data, espaiId } });
  });
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_GRUP_CREATE", resource: "MunicipiGrup", resourceId: grup.id,
    details: { espaiId, nom: grup.nom }, outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(serialitzarGrup(grup), { status: 201 });
}
