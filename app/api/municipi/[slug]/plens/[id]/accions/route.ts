import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { cancelJob, runpodPlensConfig } from "@/lib/runpod";
import { abortarLocal, encuarPle, nouToken } from "@/lib/municipi-plens-pipeline";
import { serialitzarDetall } from "@/lib/municipi-plens-db";
import { esEstatActiu } from "@/lib/municipi-plens";

type Params = { params: { slug: string; id: string } };

const schema = z.object({ accio: z.enum(["reintentar", "cancellar", "regenerar-enllac"]) });

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "EDIT");
  if (!perm.ok) return perm.response;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Acció no vàlida", "VALIDATION_ERROR", 400);
  const { accio } = parsed.data;

  const ple = await prisma.municipiPle.findFirst({ where: { id: params.id, espaiId: perm.access.espai.id } });
  if (!ple) return errorResponse("No trobat", "NOT_FOUND", 404);

  if (accio === "reintentar") {
    if (esEstatActiu(ple.estat)) return errorResponse("Aquest ple ja s'està processant", "CONFLICT", 409);
    const intents = ple.intents + 1;
    const r = await prisma.municipiPle.updateMany({
      where: { id: ple.id, estat: ple.estat },
      data: {
        estat: "PENDENT", progres: 0, fase: "Esperant torn", error: null, runpodJobId: null,
        intents, completatAt: null,
        // Una transcripció completada que es repeteix: es conserven els noms dels parlants
      },
    });
    if (!r.count) return errorResponse("L'estat del ple ha canviat: torna-ho a provar", "CONFLICT", 409);
    await encuarPle(ple.id, intents);
  } else if (accio === "cancellar") {
    if (!esEstatActiu(ple.estat)) return errorResponse("Aquest ple no s'està processant", "CONFLICT", 409);
    await prisma.municipiPle.update({ where: { id: ple.id }, data: { estat: "CANCELLAT", fase: null } });
    abortarLocal(ple.id);
    const cfg = runpodPlensConfig();
    if (cfg && ple.runpodJobId) await cancelJob(cfg, ple.runpodJobId).catch(() => null);
  } else {
    if (!ple.audioPath) return errorResponse("Aquest ple no té cap àudio descarregat", "CONFLICT", 409);
    const { token, expira } = nouToken();
    await prisma.municipiPle.update({ where: { id: ple.id }, data: { audioToken: token, audioTokenExpira: expira } });
  }

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_PLE_ACCIO", resource: "MunicipiPle", resourceId: ple.id,
    details: { espaiId: perm.access.espai.id, accio },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  const updated = await prisma.municipiPle.findUniqueOrThrow({ where: { id: ple.id }, include: { autor: { select: { id: true, name: true } } } });
  return NextResponse.json(serialitzarDetall(updated, true));
}
