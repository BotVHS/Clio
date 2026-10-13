import { NextResponse, type NextRequest } from "next/server";
import { arbreAtles } from "@/lib/atles-access";
import { guarda, potVeureAmbit } from "@/lib/atles-api";
import { normalitza } from "@/lib/atles-noms";
import type { AtlesAmbitLlista, AtlesAmbitTipus } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

const TIPUS = new Set(["CATALUNYA", "VEGUERIA", "DEMARCACIO", "MUNICIPI", "DISTRICTE", "BARRI", "ALTRE"]);

/**
 * GET /api/atles/ambits?q=&tipus=MUNICIPI,BARRI&pare=&limit= — cerca d'àmbits (cercador,
 * selector d'abast, combobox). Inclou els de fora d'abast marcats `fora` (el nom d'un
 * municipi és públic), però la resta de rutes no en donen dades.
 */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const sp = req.nextUrl.searchParams;
  const q = normalitza(sp.get("q") ?? "");
  const tipus = (sp.get("tipus") ?? "").split(",").filter((t) => TIPUS.has(t)) as AtlesAmbitTipus[];
  const pare = sp.get("pare");
  const limit = Math.min(2000, Math.max(1, Number(sp.get("limit")) || 50));
  const { ambits } = await arbreAtles();
  const puntua = (nom: string): number => {
    if (!q) return 5;
    const n = normalitza(nom);
    if (n === q) return 0;
    if (n.startsWith(q)) return 1;
    if (n.split(" ").some((p) => p.startsWith(q))) return 2;
    if (n.includes(q)) return 3;
    return 9;
  };
  const out = ambits
    .filter((a) => a.actiu !== false && (!tipus.length || tipus.includes(a.tipus)) && (!pare || a.parentId === pare))
    .map((a) => ({ a, p: /^\d{5}$/.test(sp.get("q") ?? "") ? (a.municipiIne === sp.get("q") ? 0 : 9) : puntua(a.nom) }))
    .filter((x) => x.p < 9)
    .sort((x, y) => x.p - y.p || (y.a.poblacio ?? 0) - (x.a.poblacio ?? 0) || x.a.nom.localeCompare(y.a.nom, "ca"))
    .slice(0, limit)
    .map(({ a }) => ({
      id: a.id,
      tipus: a.tipus,
      codi: a.codi,
      nom: a.nom,
      parentId: a.parentId,
      municipiIne: a.municipiIne ?? null,
      comarcaCodi: a.comarcaCodi ?? null,
      vegueriaCodi: a.vegueriaCodi ?? null,
      poblacio: a.poblacio ?? null,
      fora: !potVeureAmbit(g.ctx, a.id),
    }));
  const resposta: AtlesAmbitLlista = { ambits: out };
  return NextResponse.json(resposta);
}
