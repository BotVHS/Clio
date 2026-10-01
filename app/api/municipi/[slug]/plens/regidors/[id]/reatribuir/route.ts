import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { diaUtc, reatribuirSchema, reatribuirTorns } from "@/lib/municipi-grups-db";

type Params = { params: { slug: string; id: string } };

/**
 * Passa al regidor `id` els torns assignats a `desDe` en els plens anteriors a
 * `finsData` (p. ex. torns del regidor antic atribuïts per error al seu substitut).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const parsed = reatribuirSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const { desDe, finsData } = parsed.data;
  if (desDe === params.id) return errorResponse("Tria un regidor diferent", "VALIDATION_ERROR", 400);
  const n = await prisma.municipiRegidor.count({ where: { espaiId, id: { in: [params.id, desDe] } } });
  if (n !== 2) return errorResponse("Regidor no trobat", "NOT_FOUND", 404);

  const r = await prisma.$transaction((tx) => reatribuirTorns(tx, espaiId, desDe, params.id, diaUtc(finsData)));
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_REGIDOR_REATRIBUIR", resource: "MunicipiRegidor", resourceId: params.id,
    details: { espaiId, desDe, finsData, ...r }, outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(r);
}
