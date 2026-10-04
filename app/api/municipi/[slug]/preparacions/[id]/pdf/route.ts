import { NextRequest, NextResponse } from "next/server";
import { errorResponse, getTrustedOrigin } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { municipiBasePath, requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { accesCorpusSessio } from "@/lib/municipi-preparacio-access";
import { dadesInformePreparacio } from "@/lib/informe-preparacio/dades-server";
import { nomFitxerPreparacio } from "@/lib/informe-preparacio/dades";

export const runtime = "nodejs";
export const maxDuration = 120;

type Params = { params: { slug: string; id: string } };

/** Informes per usuari i finestra (el render fa dues passades per paginar el sumari) */
const MAX_INFORMES = 20;
const FINESTRA_MS = 10 * 60_000;

const MOTIU_ERROR = {
  NO_TROBAT: ["No trobat", 404],
  SENSE_INFORME: ["Aquesta preparació encara no té cap informe", 404],
  VERSIO_NO_TROBADA: ["Aquesta versió de l'informe no existeix", 404],
  INFORME_INVALID: ["Aquesta versió de l'informe no té un format vàlid", 422],
} as const;

/**
 * Dossier PDF de la preparació d'un ple (preparacio VIEW): la darrera versió de
 * l'informe o la indicada a `?informeId=`.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;

  const rl = checkRateLimit(`preparacio-pdf:${perm.session.user.id}`, MAX_INFORMES, FINESTRA_MS);
  if (!rl.allowed) {
    const min = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 60_000));
    return errorResponse(`Has generat massa PDF en poca estona. Torna-ho a provar d'aquí a ${min} min.`, "RATE_LIMITED", 429);
  }

  const informeId = req.nextUrl.searchParams.get("informeId");
  if (informeId && !/^[A-Za-z0-9_-]{1,64}$/.test(informeId)) return errorResponse("Versió no vàlida", "VALIDATION_ERROR", 400);

  const espai = perm.access.espai;
  try {
    const acces = await accesCorpusSessio(perm.session);
    const r = await dadesInformePreparacio(espai.id, espai.nom, params.id, {
      informeId,
      generatPer: perm.session.user.name || perm.session.user.email || "",
      origen: getTrustedOrigin(req),
      basePath: await municipiBasePath(espai.slug),
      potCorpus: acces.intervencions || acces.coneixement,
    });
    if (!r.ok) {
      const [msg, status] = MOTIU_ERROR[r.motiu];
      return errorResponse(msg, status === 422 ? "VALIDATION_ERROR" : "NOT_FOUND", status);
    }
    const { dades } = r;

    const { renderInformePreparacio } = await import("@/lib/informe-preparacio/render");
    const pdf = await renderInformePreparacio(dades);
    await audit({
      userId: perm.session.user.id, userEmail: perm.session.user.email,
      action: "MUNICIPI_PREPARACIO_INFORME_PDF", resource: "MunicipiPreparacio", resourceId: params.id,
      details: { espaiId: espai.id, informeId: dades.versio.id, versio: dades.versio.numero, bytes: pdf.length },
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    const nom = nomFitxerPreparacio(dades.preparacio.titol);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(pdf.length),
        "Content-Disposition": `attachment; filename="${nom}"; filename*=UTF-8''${encodeURIComponent(nom)}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    logger.error({ err: e, preparacioId: params.id }, "[preparacio] error generant el PDF");
    return errorResponse("No s'ha pogut generar el PDF", "INTERNAL_ERROR", 500);
  }
}
