import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { auditAtles, cos, despresDeCanvi, foraAbast, guarda } from "@/lib/atles-api";
import { conciliacioAplica } from "@/lib/atles-schemas";
import { aplicaConciliacio, conciliacioAutomatica, pendentsConciliacio } from "@/lib/atles-integracions";
import { resolMunicipi } from "@/lib/territori-catalunya";
import { invalidaArbre } from "@/lib/atles-access";
import type { AtlesConciliacioResposta, AtlesConciliacioResultat } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * GET /api/atles/conciliacio — textos de municipi sense INE (militants joves i espais
 * municipals) amb la proposta de resolució (lib/atles-noms.ts) i candidats.
 */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles.configuracio", "EDIT");
  if (!g.ok) return g.response;
  const [pendents, militantsJoves, espais] = await Promise.all([
    pendentsConciliacio(),
    prisma.militantJove.count({ where: { municipiIne: { not: null } } }),
    prisma.espaiMunicipal.count({ where: { municipiIne: { not: null } } }),
  ]);
  const resposta: AtlesConciliacioResposta = { pendents, resolts: { militantsJoves, espais } };
  return NextResponse.json(resposta);
}

/** POST /api/atles/conciliacio — aplica la resolució automàtica (segura) i/o assignacions manuals. */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles.configuracio", "EDIT");
  if (!g.ok) return g.response;
  // Afecta militants i espais de tot Catalunya
  if (!g.ctx.abast.total) return foraAbast();
  const b = await cos(req, conciliacioAplica);
  if (!b.ok) return b.response;
  const v = b.data;
  let militantsJoves = 0, espais = 0;
  if (v.auto) {
    const r = await conciliacioAutomatica();
    militantsJoves += r.militantsJoves;
    espais += r.espais;
  }
  for (const a of v.assignacions ?? []) {
    if (!resolMunicipi(a.ine)) return errorResponse(`Codi INE desconegut: ${a.ine}`, "VALIDATION_ERROR", 400);
    const n = await aplicaConciliacio(a.origen, a.text, a.ine, { desaSinonim: a.desaSinonim });
    if (a.origen === "MILITANT_JOVE") militantsJoves += n;
    else espais += n;
  }
  await auditAtles(g.ctx, "ATLES_CONCILIACIO_APPLY", "MilitantJove", null, { auto: !!v.auto, manuals: v.assignacions?.length ?? 0, militantsJoves, espais });
  invalidaArbre();
  await despresDeCanvi(g.ctx, []);
  return NextResponse.json({ militantsJoves, espais } satisfies AtlesConciliacioResultat);
}
