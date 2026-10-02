import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { dadesInforme } from "@/lib/informe-ple/dades-server";

export const runtime = "nodejs";
export const maxDuration = 120;

type Params = { params: { slug: string; id: string } };

function nomFitxer(titol: string, municipi: string): string {
  const net = `${titol} - ${municipi}`.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ._-]+/g, "").replace(/\s+/g, " ").trim();
  return `Informe ${net || "ple"}.pdf`;
}

/** Informe PDF de l'anàlisi IA acceptada d'un ple. */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;

  const dades = await dadesInforme(perm.access.espai.id, params.id, perm.session.user.name || perm.session.user.email || "");
  if (!dades) return errorResponse("Aquest ple no té cap anàlisi IA acceptada", "NOT_FOUND", 404);

  try {
    const { renderInforme } = await import("@/lib/informe-ple/render");
    const pdf = await renderInforme(dades);
    await audit({
      userId: perm.session.user.id, userEmail: perm.session.user.email,
      action: "MUNICIPI_PLE_INFORME_PDF", resource: "MunicipiPle", resourceId: params.id,
      details: { espaiId: perm.access.espai.id, bytes: pdf.length },
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    const nom = nomFitxer(dades.ple.titol, dades.municipi.nom);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(pdf.length),
        "Content-Disposition": `${req.nextUrl.searchParams.get("inline") === "1" ? "inline" : "attachment"}; filename="${nom}"; filename*=UTF-8''${encodeURIComponent(nom)}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    logger.error({ err: e, pleId: params.id }, "[plens] error generant l'informe PDF");
    return errorResponse("No s'ha pogut generar l'informe", "INTERNAL_ERROR", 500);
  }
}
