import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { auditAtles, despresDeCanvi, guarda } from "@/lib/atles-api";
import { importa, llegeixFitxer } from "@/lib/atles-import-servei";
import { invalidaArbre } from "@/lib/atles-access";
import type { AtlesImportTipus } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

const TIPUS: AtlesImportTipus[] = ["ESTATS", "RESULTATS", "RECOMPTES", "PERSONES", "CANDIDATS", "CARRECS", "REGIDORS"];
const MAX_BYTES = 10 * 1024 * 1024;

/**
 * POST /api/atles/importar — multipart: `fitxer` (CSV o XLSX), `tipus`, `mode`
 * (PREVISUALITZA per defecte | APLICA) i `eleccioId` (resultats i candidats).
 * Previsualitza = diff sense escriure ("312 sense canvis · 41 actualitzacions · 9 nous ·
 * 6 errors"); Aplica = escriu les files vàlides. Requereix atles.importar i el permís
 * d'edició corresponent al tipus (persones → atles.persones, candidats → atles.candidatures,
 * càrrecs → atles.organs).
 */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles.importar", "EDIT");
  if (!g.ok) return g.response;
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return errorResponse("Cal enviar un formulari multipart", "VALIDATION_ERROR", 400);
  }
  const fitxer = form.get("fitxer");
  const tipus = String(form.get("tipus") ?? "") as AtlesImportTipus;
  const aplica = String(form.get("mode") ?? "PREVISUALITZA").toUpperCase() === "APLICA";
  const eleccioId = (form.get("eleccioId") as string | null) || null;
  if (!TIPUS.includes(tipus)) return errorResponse("Tipus d'importació no vàlid", "VALIDATION_ERROR", 400);
  if (!fitxer || typeof fitxer === "string") return errorResponse("Falta el fitxer", "VALIDATION_ERROR", 400);
  if (fitxer.size > MAX_BYTES) return errorResponse("El fitxer és massa gran (màxim 10 MB)", "PAYLOAD_TOO_LARGE", 413);
  if (!/\.(csv|txt|xlsx)$/i.test(fitxer.name)) return errorResponse("Format no admès (CSV o XLSX)", "VALIDATION_ERROR", 400);
  const buf = Buffer.from(await fitxer.arrayBuffer());
  let llegit: { capcalera: string[]; files: string[][] };
  try {
    llegit = await llegeixFitxer(fitxer.name, buf);
  } catch {
    return errorResponse("No s'ha pogut llegir el fitxer", "VALIDATION_ERROR", 400);
  }
  if (!llegit.capcalera.length) return errorResponse("El fitxer és buit", "VALIDATION_ERROR", 400);
  try {
    const { resultat, afectats } = await importa({ tipus, aplica, capcalera: llegit.capcalera, files: llegit.files, eleccioId, perm: g.ctx.perm, abast: g.ctx.abast, userId: g.ctx.userId });
    if (aplica) {
      await auditAtles(g.ctx, "ATLES_IMPORT", "AtlesImportacio", null, { tipus, fitxer: fitxer.name, midaBytes: fitxer.size, ...resultat.totals });
      invalidaArbre();
      await despresDeCanvi(g.ctx, afectats, "Importació");
    }
    return NextResponse.json(resultat);
  } catch (e) {
    if (e instanceof Error && e.message === "FORBIDDEN") return errorResponse("No tens permís d'edició per a aquest tipus de dades", "FORBIDDEN", 403);
    throw e;
  }
}
