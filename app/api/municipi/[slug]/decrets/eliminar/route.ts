import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { parseFiltresDecrets, whereFiltresDecrets } from "@/lib/municipi-decrets-filtres";
import { MAX_IDS_ESBORRAT, parseIdsEsborrat } from "@/lib/municipi-decrets-duplicats";

/**
 * Esborrat massiu de decrets (permís «Eliminar decrets»). Dues formes:
 *  - { ids: string[] }: els decrets seleccionats (màxim 500).
 *  - { filtres: {...mateixos paràmetres que GET /decrets}, esperats: n }: tots
 *    els que compleixen els filtres. `esperats` és el recompte que ha vist
 *    l'usuari en confirmar: si ha canviat (importacions noves...), 409 i no
 *    s'esborra res.
 * Les targetes del tauler vinculades es conserven sense el vincle (SetNull).
 */
export async function POST(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "decrets.eliminar", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  let body: { ids?: unknown; filtres?: unknown; esperats?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorResponse("JSON invàlid", "BAD_REQUEST", 400);
  }

  let where: { espaiId: string; id?: { in: string[] }; AND?: ReturnType<typeof whereFiltresDecrets> };
  let mode: "ids" | "filtres";
  if (body.ids !== undefined) {
    const ids = parseIdsEsborrat(body.ids);
    if (!ids) return errorResponse(`Cal una llista d'entre 1 i ${MAX_IDS_ESBORRAT} decrets`, "VALIDATION_ERROR", 400);
    where = { espaiId, id: { in: ids } };
    mode = "ids";
  } else if (body.filtres && typeof body.filtres === "object" && !Array.isArray(body.filtres)) {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(body.filtres as Record<string, unknown>)) {
      if (typeof v === "string" && v) sp.set(k, v);
    }
    const and = whereFiltresDecrets(parseFiltresDecrets(sp));
    where = { espaiId, ...(and.length && { AND: and }) };
    mode = "filtres";
    const esperats = typeof body.esperats === "number" ? body.esperats : -1;
    const total = await prisma.municipiDecret.count({ where });
    if (total !== esperats) {
      return errorResponse(`El nombre de decrets ha canviat (${total}); torna-ho a confirmar`, "CONFLICT", 409);
    }
  } else {
    return errorResponse("Cal indicar `ids` o `filtres`", "VALIDATION_ERROR", 400);
  }

  const { count } = await prisma.municipiDecret.deleteMany({ where });

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_DECRET_BULK_DELETE", resource: "MunicipiDecret",
    details: { espaiId, mode, eliminats: count, ...(mode === "filtres" && { filtres: body.filtres }) },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return NextResponse.json({ eliminats: count });
}
