import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { proveidorDecrets } from "@/lib/runpod-llm";
import { preferenciaIaEspai } from "@/lib/municipi-ia-config";
import { missatgesXat, preguntarXat, PreparacioError } from "@/lib/municipi-preparacio-server";
import { accesCorpusSessio } from "@/lib/municipi-preparacio-access";

export const maxDuration = 300;

type Params = { params: { slug: string; id: string } };

async function existeix(espaiId: string, id: string) {
  return !!(await prisma.municipiPreparacio.findFirst({ where: { id, espaiId }, select: { id: true } }));
}

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  if (!(await existeix(perm.access.espai.id, params.id))) return errorResponse("No trobat", "NOT_FOUND", 404);
  const model = proveidorDecrets(await preferenciaIaEspai(perm.access.espai.id, "PREPARACIO"), "PREPARACIO")?.model ?? null;
  return NextResponse.json({ missatges: await missatgesXat(params.id), model }, { headers: { "Cache-Control": "private, no-store" } });
}

const schema = z.object({ missatge: z.string().trim().min(1).max(4000) });

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Missatge no vàlid", "VALIDATION_ERROR", 400);
  if (!(await existeix(perm.access.espai.id, params.id))) return errorResponse("No trobat", "NOT_FOUND", 404);
  try {
    const r = await preguntarXat(perm.access.espai.id, params.id, perm.session.user.id, parsed.data.missatge, await accesCorpusSessio(perm.session));
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_PREPARACIO_XAT", resource: "MunicipiPreparacio", resourceId: params.id,
      details: { caracters: parsed.data.missatge.length },
    });
    return NextResponse.json(r);
  } catch (e) {
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_PREPARACIO_XAT", resource: "MunicipiPreparacio", resourceId: params.id,
      details: { caracters: parsed.data.missatge.length, motiu: e instanceof PreparacioError ? "VALIDACIO" : "UPSTREAM" },
      outcome: e instanceof PreparacioError ? "FAILURE" : "ERROR",
    });
    if (e instanceof PreparacioError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    logger.warn({ err: e instanceof Error ? e.message : String(e) }, "[preparacio] error del xat");
    return errorResponse("La IA no ha pogut respondre. Torna-ho a provar.", "UPSTREAM_ERROR", 502);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  if (!(await existeix(perm.access.espai.id, params.id))) return errorResponse("No trobat", "NOT_FOUND", 404);
  const { count } = await prisma.municipiPreparacioMissatge.deleteMany({ where: { preparacioId: params.id } });
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_PREPARACIO_XAT_DELETE", resource: "MunicipiPreparacio", resourceId: params.id,
    details: { missatges: count },
  });
  return NextResponse.json({ ok: true });
}
