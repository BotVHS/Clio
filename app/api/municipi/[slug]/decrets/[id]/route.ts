import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { analisiSenseCorpus, currentMunicipiUser, potVeureCorpusClio, requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

type Params = { params: { slug: string; id: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "VIEW");
  if (!perm.ok) return perm.response;

  const decret = await prisma.municipiDecret.findFirst({
    where: { id: params.id, espaiId: perm.access.espai.id },
    include: { autor: { select: { id: true, name: true } } },
  });

  if (!decret) return errorResponse("No trobat", "NOT_FOUND", 404);
  // El vector d'embedding (milers de nombres) no el necessita el client
  const { embedding: _embedding, ...decretSenseVector } = decret;
  void _embedding;

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_DECRET_VIEW", resource: "MunicipiDecret", resourceId: params.id,
    details: { espaiId: perm.access.espai.id },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  // La síntesi i les cites de l'Analista provenen del corpus de Clio
  const veuCorpus = await potVeureCorpusClio(await currentMunicipiUser(perm.session));
  return NextResponse.json(veuCorpus ? decretSenseVector : { ...decretSenseVector, analisi: analisiSenseCorpus(decret.analisi) });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "decrets.eliminar", "EDIT");
  if (!perm.ok) return perm.response;

  const decret = await prisma.municipiDecret.findFirst({ where: { id: params.id, espaiId: perm.access.espai.id } });
  if (!decret) return errorResponse("No trobat", "NOT_FOUND", 404);

  await prisma.municipiDecret.delete({ where: { id: params.id } });
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_DECRET_DELETE", resource: "MunicipiDecret", resourceId: params.id,
    details: { espaiId: perm.access.espai.id },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
