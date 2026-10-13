/**
 * GET /api/public/dia-d/coord/cua — safata unificada d'incidències i sol·licituds de l'àmbit
 * del coordinador (o del war room), ordenada per prioritat i temps d'espera vs SLA.
 * Paràmetres: vista=totes|meves|sense-assignar|vencudes|escalades|escalats-a-mi|resoltes,
 * kind=INCIDENCIA|SOLLICITUD, des=<ISO> (deltes), nivell+ref (baixar a un sub-àmbit),
 * eleccio=<id> (usuaris de Clio).
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { json } from "@/lib/diad";
import { requireActorDiaD } from "@/lib/diad-acces";
import { carregaElements, resumCua } from "@/lib/diad-triatge";
import { dinsAmbit, rangNivell, type Ambit } from "@/lib/diad-core";
import { zNivell } from "@/lib/diad-schemas";
import { etiquetaAmbit } from "@/lib/diad-territori";
import type { CuaResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const r = await requireActorDiaD(req, { nomesCoordinadors: true });
  if (!r.ok) return r.response;
  const a = r.actor;
  const sp = req.nextUrl.searchParams;
  const vista = sp.get("vista") ?? "totes";
  const kind = sp.get("kind");
  const desRaw = sp.get("des");
  const des = desRaw && !Number.isNaN(Date.parse(desRaw)) ? new Date(desRaw) : null;
  const ara = new Date();
  let items = await carregaElements(
    a,
    {
      kind: kind === "INCIDENCIA" || kind === "SOLLICITUD" ? kind : undefined,
      des,
      ...(vista === "resoltes" ? { estat: ["RESOLTA", "DESCARTADA", "CANCELLADA"] } : des ? {} : { nomesOberts: true }),
      limit: 600,
    },
    ara
  );
  // Sub-àmbit (només si és dins d'un àmbit propi; mai s'amplia l'àmbit)
  const nivell = zNivell.safeParse(sp.get("nivell"));
  const ref = sp.get("ref");
  if (nivell.success && nivell.data !== "NACIONAL" && ref) {
    const sub: Ambit = { nivell: nivell.data, vegueriaCodi: ref, comarcaCodi: ref, municipiIne: ref, colegiId: ref };
    const mesesSub = await prisma.diaDMesa.findMany({ where: { eleccioId: a.eleccioId, id: { in: items.map((i) => i.mesaId).filter((x): x is string => !!x) } }, select: { id: true, colegiId: true, municipiIne: true, comarcaCodi: true, vegueriaCodi: true } });
    const perMesa = new Map(mesesSub.map((m) => [m.id, m]));
    items = items.filter((i) => {
      const m = i.mesaId ? perMesa.get(i.mesaId) : null;
      return dinsAmbit(sub, m ?? { colegiId: i.colegiId, municipiIne: i.municipiIne });
    });
  }
  const clau = a.clauAssignacio;
  const rangMax = Math.max(...a.ambits.map((x) => rangNivell(x.nivell)), a.warroom ? rangNivell("NACIONAL") : -1);
  switch (vista) {
    case "meves":
      items = items.filter((i) => i.assignadaA?.id === clau);
      break;
    case "sense-assignar":
      items = items.filter((i) => !i.assignadaA);
      break;
    case "vencudes":
      items = items.filter((i) => i.sla.vencut);
      break;
    case "escalades":
      items = items.filter((i) => i.escalats > 0);
      break;
    case "escalats-a-mi":
      items = items.filter((i) => rangNivell(i.nivellActual) >= rangMax && i.escalats > 0);
      break;
  }
  const colegis = new Map((await prisma.diaDColegi.findMany({ where: { id: { in: a.ambits.map((x) => x.colegiId).filter((x): x is string => !!x) } }, select: { id: true, nom: true } })).map((c) => [c.id, c.nom]));
  return json<CuaResposta>({
    generatAt: ara.toISOString(),
    items,
    resum: resumCua(items, a, ara),
    ambits: a.ambits.map((x) => ({ ...x, etiqueta: etiquetaAmbit(x, x.colegiId ? colegis.get(x.colegiId) : null) })),
  });
}
