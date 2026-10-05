import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi, campsCanviats } from "@/lib/municipi-audit";
import { PreparacioError } from "@/lib/municipi-preparacio-server";
import { actualitzarConclusions, iniciarConclusions, obtenirConclusions } from "@/lib/municipi-conclusions-server";

type Params = { params: { slug: string; id: string } };

/** GET → ConclusionsDetall (la versió vigent o `?versio=<id>`) */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  const versio = req.nextUrl.searchParams.get("versio");
  if (versio && !/^[A-Za-z0-9_-]{1,64}$/.test(versio)) return errorResponse("Versió no vàlida", "VALIDATION_ERROR", 400);
  const c = await obtenirConclusions(perm.access.espai.id, params.id, { versioId: versio, potEditar: canMunicipi(perm.access, "preparacio", "EDIT") });
  if (!c) return errorResponse("No trobat", "NOT_FOUND", 404);
  return NextResponse.json(c, { headers: { "Cache-Control": "private, no-store" } });
}

const schema = z.object({
  pleId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).nullable().optional(),
  notes: z.string().max(20_000).nullable().optional(),
});

/** PATCH { pleId?, notes? } → ConclusionsDetall */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;
  try {
    if (!(await actualitzarConclusions(espaiId, params.id, parsed.data))) return errorResponse("No trobat", "NOT_FOUND", 404);
  } catch (e) {
    if (e instanceof PreparacioError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    throw e;
  }
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_PREPARACIO_CONCLUSIONS_UPDATE", resource: "MunicipiPreparacio", resourceId: params.id,
    details: { camps: campsCanviats(parsed.data), ...(parsed.data.pleId !== undefined && { pleId: parsed.data.pleId }) },
  });
  return NextResponse.json(await obtenirConclusions(espaiId, params.id, { potEditar: true }));
}

/** POST → genera (o regenera) les conclusions amb el model d'IA de l'espai, en segon pla */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const p = await prisma.municipiPreparacio.findFirst({ where: { id: params.id, espaiId }, select: { id: true } });
  if (!p) return errorResponse("No trobat", "NOT_FOUND", 404);
  try {
    const estat = await iniciarConclusions(espaiId, p.id, perm.session.user.id);
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_PREPARACIO_CONCLUSIONS", resource: "MunicipiPreparacio", resourceId: p.id,
      details: { origen: "APP" },
    });
    return NextResponse.json({ estat }, { status: 202 });
  } catch (e) {
    if (e instanceof PreparacioError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    throw e;
  }
}
