import { NextResponse, type NextRequest } from "next/server";
import { auditAtles, despresDeCanvi, guarda, potEditarAmbit } from "@/lib/atles-api";
import { sincronitzaRegidors } from "@/lib/atles-integracions";
import type { AtlesSincronitzacioRegidors } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * POST /api/atles/regidors/sincronitza — llegeix els regidors propis dels espais municipals
 * enllaçats (EspaiMunicipal.municipiIne): MunicipiRegidor amb `propi` o del grup `propi`.
 * Crea o actualitza AtlesRegidor (municipiRegidorId) i dona de baixa els que ja no ho són.
 */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles", "EDIT");
  if (!g.ok) return g.response;
  const r: AtlesSincronitzacioRegidors & { ambits: string[] } = await sincronitzaRegidors((ambitId) => potEditarAmbit(g.ctx, ambitId));
  await auditAtles(g.ctx, "ATLES_REGIDORS_SYNC", "AtlesRegidor", null, { espais: r.espais, creats: r.creats, actualitzats: r.actualitzats, baixes: r.baixes });
  await despresDeCanvi(g.ctx, r.ambits);
  const { ambits: _a, ...resposta } = r;
  return NextResponse.json(resposta);
}
