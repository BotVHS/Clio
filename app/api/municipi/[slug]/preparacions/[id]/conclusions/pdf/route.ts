import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { checkRateLimit } from "@/lib/rate-limit";
import { dadesConclusionsPdf } from "@/lib/informe-conclusions/dades-server";
import { nomFitxerConclusions } from "@/lib/informe-conclusions/dades";

export const runtime = "nodejs";
export const maxDuration = 120;

type Params = { params: { slug: string; id: string } };

const MAX_PDF = 20;
const FINESTRA_MS = 10 * 60_000;

const MOTIU_ERROR = {
  NO_TROBAT: ["No trobat", 404],
  SENSE_CONCLUSIONS: ["Aquest projecte encara no té conclusions", 404],
  VERSIO_NO_TROBADA: ["Aquesta versió de les conclusions no existeix", 404],
  CONCLUSIONS_INVALIDES: ["Aquesta versió de les conclusions no té un format vàlid", 422],
} as const;

/** PDF de les conclusions del ple (preparacio VIEW): la versió vigent o `?versio=<id>`. */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;

  const rl = checkRateLimit(`conclusions-pdf:${perm.session.user.id}`, MAX_PDF, FINESTRA_MS);
  if (!rl.allowed) {
    const min = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 60_000));
    return errorResponse(`Has generat massa PDF en poca estona. Torna-ho a provar d'aquí a ${min} min.`, "RATE_LIMITED", 429);
  }
  const versio = req.nextUrl.searchParams.get("versio");
  if (versio && !/^[A-Za-z0-9_-]{1,64}$/.test(versio)) return errorResponse("Versió no vàlida", "VALIDATION_ERROR", 400);

  const espai = perm.access.espai;
  try {
    const r = await dadesConclusionsPdf(espai.id, espai.nom, params.id, { versioId: versio, generatPer: perm.session.user.name || perm.session.user.email || "" });
    if (!r.ok) {
      const [msg, status] = MOTIU_ERROR[r.motiu];
      return errorResponse(msg, status === 422 ? "VALIDATION_ERROR" : "NOT_FOUND", status);
    }
    const { renderConclusions } = await import("@/lib/informe-conclusions/render");
    const pdf = await renderConclusions(r.dades);
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_PREPARACIO_CONCLUSIONS_PDF", resource: "MunicipiPreparacio", resourceId: params.id,
      details: { conclusioId: r.dades.versio.id, versio: r.dades.versio.numero, bytes: pdf.length },
    });
    const nom = nomFitxerConclusions(r.dades.preparacio.titol);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(pdf.length),
        "Content-Disposition": `attachment; filename="${nom}"; filename*=UTF-8''${encodeURIComponent(nom)}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    logger.error({ err: e, preparacioId: params.id }, "[conclusions] error generant el PDF");
    return errorResponse("No s'ha pogut generar el PDF", "INTERNAL_ERROR", 500);
  }
}
