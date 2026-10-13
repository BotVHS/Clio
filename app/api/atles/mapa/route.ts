import { NextResponse, type NextRequest } from "next/server";
import { calcul, guarda, permisosResposta } from "@/lib/atles-api";
import { calculaKpi, filesMapa } from "@/lib/atles-agregats";
import type { AtlesMapaResposta } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * GET /api/atles/mapa?eleccio= — payload compacte de TOTES les capes del mapa (una fila
 * per municipi i per districte/barri de Barcelona) + KPI. Filtrat per l'abast territorial
 * (els àmbits de fora arriben marcats `fora` i sense dades) i amb els comptadors de
 * militància emmascarats per sota del llindar si no hi ha permís atles.persones.
 */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const eleccio = req.nextUrl.searchParams.get("eleccio")?.slice(0, 64) || null;
  const { inst, ctx, alertes, radar } = await calcul(eleccio);
  const opcions = { perm: g.ctx.perm, abast: g.ctx.abast, alertes, radar };
  const d = inst.dades;
  const resposta: AtlesMapaResposta = {
    v: 1,
    generat: new Date(inst.carregadaA).toISOString(),
    eleccio: d.eleccio ? { id: d.eleccio.id, tipus: d.eleccio.tipus, nom: d.eleccio.nom, data: d.eleccio.data.toISOString().slice(0, 10) } : null,
    eleccioResultats: inst.eleccioResultats,
    estats: ctx.ix.estatsActius.map((e) => ({ clau: e.clau, nom: e.nom, ordre: e.ordre, color: e.color, presencia: e.presencia })),
    estatsCandidatura: d.cataleg.estatsCandidatura.filter((e) => e.actiu).sort((a, b) => a.ordre - b.ordre).map((e) => ({ clau: e.clau, nom: e.nom, ordre: e.ordre, color: e.color, fase: e.fase })),
    llindarComptadors: d.parametres.llindarComptadors,
    files: filesMapa(ctx, opcions),
    kpi: calculaKpi(ctx, opcions),
    permisos: await permisosResposta(g.ctx),
  };
  return NextResponse.json(resposta, { headers: { "Cache-Control": "private, max-age=30" } });
}
