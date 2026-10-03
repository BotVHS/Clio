import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { iniciarInforme, PreparacioError } from "@/lib/municipi-preparacio-server";
import { accesCorpusSessio } from "@/lib/municipi-preparacio-access";

/** GET → estat de la generació (per fer-ne el seguiment) */
export async function GET(_req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  const p = await prisma.municipiPreparacio.findFirst({
    where: { id: params.id, espaiId: perm.access.espai.id },
    select: { informeEstat: true, informeError: true, informeFase: true, informes: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, createdAt: true } } },
  });
  if (!p) return errorResponse("No trobat", "NOT_FOUND", 404);
  return NextResponse.json(
    { estat: p.informeEstat, error: p.informeError, fase: p.informeFase, darrerInformeId: p.informes[0]?.id ?? null, darrerInformeAt: p.informes[0]?.createdAt.toISOString() ?? null },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

/** POST → genera (o regenera) l'informe amb el model d'IA de l'espai, en segon pla */
export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const p = await prisma.municipiPreparacio.findFirst({ where: { id: params.id, espaiId }, select: { id: true } });
  if (!p) return errorResponse("No trobat", "NOT_FOUND", 404);
  try {
    const estat = await iniciarInforme(espaiId, p.id, perm.session.user.id, await accesCorpusSessio(perm.session));
    await audit({
      userId: perm.session.user.id, userEmail: perm.session.user.email,
      action: "MUNICIPI_PREPARACIO_INFORME", resource: "MunicipiPreparacio", resourceId: p.id,
      details: { espaiId, origen: "APP" }, outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    return NextResponse.json({ estat }, { status: 202 });
  } catch (e) {
    if (e instanceof PreparacioError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    throw e;
  }
}
