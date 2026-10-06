import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { diputacioAgregats } from "@/lib/diputacions/agregats";

/**
 * GET /api/institucions/comparativa?institucio=a,b — indicadors comparables
 * (per defecte, totes les institucions actives).
 */
export async function GET(req: NextRequest) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;
  const slugs = new URL(req.url).searchParams.getAll("institucio").flatMap((v) => v.split(",")).filter(Boolean).slice(0, 20);
  const dips = await prisma.diputacio.findMany({
    where: slugs.length ? { slug: { in: slugs } } : { actiu: true },
    orderBy: [{ ordre: "asc" }, { nom: "asc" }],
    select: { id: true, slug: true, nom: true, tipus: true, poblacio: true, colorPrimari: true },
  });
  const files = [];
  for (const d of dips) {
    const a = await diputacioAgregats(d.id);
    const ultim = [...a.pressupostPerAny].reverse().find((p) => p.total > 0);
    const ultimLiq = [...a.pressupostPerAny].reverse().find((p) => (p.liquidat ?? 0) > 0);
    const l = a.licitacions;
    files.push({
      ...d,
      pressupost: ultim ? { any: ultim.anyExercici, total: ultim.total, perHabitant: d.poblacio ? Math.round(ultim.total / d.poblacio) : null } : null,
      execucio: ultimLiq && ultimLiq.liquidat ? { any: ultimLiq.anyExercici, liquidat: ultimLiq.liquidat, pct: ultimLiq.total ? Math.round((ultimLiq.liquidat / ultimLiq.total) * 1000) / 10 : null } : null,
      contractes: { n: l.totalContractes, import: l.importTotal, pctMenors: l.totalContractes ? Math.round((l.menors.n / l.totalContractes) * 1000) / 10 : 0, unaOferta: l.unaOferta, concentracioTop3: l.concentracioTop3Pct, topProveidor: l.topProveidors[0] ?? null },
      subvencions: { n: a.subvencions.n, import: a.subvencions.import, darrerAny: a.subvencions.perAny[a.subvencions.perAny.length - 1] ?? null },
      convenis: a.convenis,
      retribucions: a.retribucions,
      deute: a.deute[a.deute.length - 1] ?? null,
      alertes: a.alertes,
      actes: a.actes,
    });
  }
  return NextResponse.json({ items: files });
}
