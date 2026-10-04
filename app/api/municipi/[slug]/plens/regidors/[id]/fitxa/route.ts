import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import type { FitxaResponse } from "@/lib/municipi-regidor-fitxa";
import { carregarFitxa, esAdminFitxa, potAnalitzarPerfil, potVeurePerfil } from "@/lib/municipi-regidor-fitxa-server";

export const runtime = "nodejs";

type Params = { params: { slug: string; id: string } };

/**
 * Fitxa personal d'un regidor/a (plens VIEW): dades automàtiques de tots els
 * plens transcrits, elements de les anàlisis IA i de la transversal vigent.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  try {
    const dades = await carregarFitxa(perm.access.espai.id, params.id);
    if (!dades) return errorResponse("No trobat", "NOT_FOUND", 404);
    const body: FitxaResponse = {
      fitxa: dades.fitxa,
      regidor: dades.regidor,
      grups: dades.grups,
      regidors: dades.regidors,
      plens: dades.plens,
      permisos: { admin: esAdminFitxa(perm.access), potAnalitzar: potAnalitzarPerfil(perm.access), potVeurePerfil: potVeurePerfil(perm.access) },
    };
    await auditMunicipi(perm, req, { action: "MUNICIPI_REGIDOR_FITXA_VIEW", resource: "MunicipiRegidor", resourceId: params.id });
    return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    logger.error({ err: e, regidorId: params.id }, "[regidors] error calculant la fitxa");
    return errorResponse("No s'ha pogut calcular la fitxa", "INTERNAL_ERROR", 500);
  }
}
