import { NextRequest, NextResponse } from "next/server";
import { errorResponse, getTrustedOrigin } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { municipiBasePath, requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { potVeurePerfil } from "@/lib/municipi-regidor-fitxa-server";
import { dadesInformeRegidor } from "@/lib/informe-regidor/dades-server";
import { nomFitxerFitxa } from "@/lib/informe-regidor/dades";

export const runtime = "nodejs";
export const maxDuration = 120;

type Params = { params: { slug: string; id: string } };

/** Informes per usuari i finestra (el càlcul de la fitxa llegeix tots els plens) */
const MAX_INFORMES = 20;
const FINESTRA_MS = 10 * 60_000;

/**
 * Fitxa del regidor/a en PDF (plens VIEW). L'anàlisi de personalitat només
 * hi surt si el sol·licitant la pot veure (`plens.personalitat` o administrador);
 * si no, se n'omet la secció sencera.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;

  const rl = checkRateLimit(`regidor-informe:${perm.session.user.id}`, MAX_INFORMES, FINESTRA_MS);
  if (!rl.allowed) {
    const min = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 60_000));
    return errorResponse(`Has generat massa fitxes en poca estona. Torna-ho a provar d'aquí a ${min} min.`, "RATE_LIMITED", 429);
  }

  const espai = perm.access.espai;
  const veuPerfil = potVeurePerfil(perm.access);
  try {
    const dades = await dadesInformeRegidor(espai.id, espai.nom, params.id, {
      potVeurePerfil: veuPerfil,
      generatPer: perm.session.user.name || perm.session.user.email || "",
      origen: getTrustedOrigin(req),
      basePath: await municipiBasePath(espai.slug),
      slug: espai.slug,
    });
    if (!dades) return errorResponse("No trobat", "NOT_FOUND", 404);

    const { renderInformeRegidor } = await import("@/lib/informe-regidor/render");
    const pdf = await renderInformeRegidor(dades);
    await audit({
      userId: perm.session.user.id, userEmail: perm.session.user.email,
      action: "MUNICIPI_REGIDOR_INFORME_PDF", resource: "MunicipiRegidor", resourceId: params.id,
      details: { espaiId: espai.id, nom: dades.regidor.nom, ambPersonalitat: !!dades.personalitat?.perfil, bytes: pdf.length },
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    const nom = nomFitxerFitxa(dades.regidor.nom);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(pdf.length),
        "Content-Disposition": `${req.nextUrl.searchParams.get("inline") === "1" ? "inline" : "attachment"}; filename="${nom}"; filename*=UTF-8''${encodeURIComponent(nom)}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    logger.error({ err: e, regidorId: params.id }, "[regidors] error generant la fitxa en PDF");
    return errorResponse("No s'ha pogut generar la fitxa en PDF", "INTERNAL_ERROR", 500);
  }
}
