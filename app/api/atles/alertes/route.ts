import { NextResponse, type NextRequest } from "next/server";
import { calcul, guarda, potVeureAmbit } from "@/lib/atles-api";
import { vistaAlerta } from "@/lib/atles-vistes";
import type { AtlesAlertesResposta, AtlesSeveritat } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * GET /api/atles/alertes?ambit=&severitat=&regla=&ocultes=1 — alertes calculades dins
 * l'abast (`ambit` inclou el subarbre). Amb `ocultes=1`, també les descartades i ajornades.
 */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const sp = req.nextUrl.searchParams;
  const { ctx, alertes, alertesTotes } = await calcul(sp.get("eleccio")?.slice(0, 64) || null);
  const ambit = sp.get("ambit");
  const dins = ambit ? new Set(ctx.arbre.descendents(ambit)) : null;
  const sev = sp.get("severitat") as AtlesSeveritat | null;
  const regla = sp.get("regla");
  const llista = (sp.get("ocultes") === "1" ? alertesTotes : alertes).filter(
    (a) =>
      (a.ambitId ? potVeureAmbit(g.ctx, a.ambitId) : g.ctx.abast.total) &&
      (!dins || (a.ambitId !== null && dins.has(a.ambitId))) &&
      (!sev || a.severitat === sev) &&
      (!regla || a.regla === regla)
  );
  const perSeveritat = { CRITICA: 0, AVIS: 0, INFO: 0 };
  const perRegla: Record<string, number> = {};
  for (const a of llista) {
    if (!a.oculta) perSeveritat[a.severitat]++;
    perRegla[a.regla] = (perRegla[a.regla] ?? 0) + 1;
  }
  const resposta: AtlesAlertesResposta = { alertes: llista.map((a) => vistaAlerta(a, ctx.ambits)), perSeveritat, perRegla };
  return NextResponse.json(resposta);
}
