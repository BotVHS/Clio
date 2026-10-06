import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { checkPermission } from "@/lib/api-permissions";
import { WHERE_ADJUDICAT } from "@/lib/diputacions/agregats";
import { esEntitatPublica } from "@/lib/diputacions/alertes-core";

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

/**
 * GET /api/institucions/rankings?institucio=a,b&desDe=2023-01-01&privats=1
 * Rànquings transversals: adjudicataris, contractes menors, una sola oferta,
 * beneficiaris de subvencions, retribucions i increments.
 */
export async function GET(req: NextRequest) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;
  const sp = new URL(req.url).searchParams;
  const slugs = sp.getAll("institucio").flatMap((v) => v.split(",")).filter(Boolean);
  const desDeStr = sp.get("desDe");
  const desDe = desDeStr && /^\d{4}-\d{2}-\d{2}$/.test(desDeStr) ? new Date(`${desDeStr}T00:00:00Z`) : new Date(Date.UTC(new Date().getUTCFullYear() - 3, 0, 1));
  const privats = sp.get("privats") !== "0";
  const dips = await prisma.diputacio.findMany({ where: slugs.length ? { slug: { in: slugs } } : {}, select: { id: true, slug: true, nom: true } });
  const ids = dips.map((d) => d.id);
  const nomDe = new Map(dips.map((d) => [d.id, d]));

  const whereLic: Prisma.DiputacioLicitacioWhereInput = { diputacioId: { in: ids }, ...WHERE_ADJUDICAT, dataAdjudicacio: { gte: desDe }, adjudicatari: { not: null } };
  const [adj, menors, unaOferta, benef, retribDarrer, increments] = await Promise.all([
    prisma.diputacioLicitacio.groupBy({ by: ["adjudicatari"], where: whereLic, _sum: { importAdjudicacio: true }, _count: true, orderBy: { _sum: { importAdjudicacio: "desc" } }, take: 80 }),
    prisma.diputacioLicitacio.groupBy({ by: ["adjudicatari"], where: { ...whereLic, font: "RPC", estat: "menor" }, _sum: { importAdjudicacio: true }, _count: true, orderBy: { _count: { adjudicatari: "desc" } }, take: 50 }),
    prisma.diputacioLicitacio.groupBy({ by: ["adjudicatari"], where: { ...whereLic, ofertesRebudes: 1 }, _sum: { importAdjudicacio: true }, _count: true, orderBy: { _sum: { importAdjudicacio: "desc" } }, take: 30 }),
    prisma.diputacioSubvencio.groupBy({ by: ["beneficiari"], where: { diputacioId: { in: ids }, dataConcessio: { gte: desDe }, beneficiari: { not: null } }, _sum: { import: true }, _count: true, orderBy: { _sum: { import: "desc" } }, take: 200 }),
    prisma.diputacioRetribucio.findMany({ where: { diputacioId: { in: ids }, tipus: "ELECTE", importAnualBrut: { not: null } }, orderBy: [{ any: "desc" }, { importAnualBrut: "desc" }], take: 400, select: { id: true, diputacioId: true, any: true, nom: true, carrec: true, grupPolitic: true, importAnualBrut: true } }),
    prisma.institucioAlerta.findMany({ where: { diputacioId: { in: ids }, regla: "INCREMENT_RETRIBUCIO" }, orderBy: { import: "desc" }, take: 30, select: { id: true, diputacioId: true, titol: true, entitat: true, import: true, dades: true } }),
  ]);

  // Institucions per adjudicatari (en quantes treballa)
  const topNoms = adj.slice(0, 40).map((a) => a.adjudicatari!);
  const presencia = await prisma.diputacioLicitacio.groupBy({ by: ["adjudicatari", "diputacioId"], where: { ...whereLic, adjudicatari: { in: topNoms } }, _count: true });
  const institucionsDe = (nom: string) => presencia.filter((p) => p.adjudicatari === nom).map((p) => nomDe.get(p.diputacioId)?.slug).filter(Boolean);

  const darrerAnyPerDip = new Map<string, number>();
  for (const r of retribDarrer) if (!darrerAnyPerDip.has(r.diputacioId)) darrerAnyPerDip.set(r.diputacioId, r.any);
  const retribucions = retribDarrer
    .filter((r) => darrerAnyPerDip.get(r.diputacioId) === r.any)
    .sort((a, b) => n(b.importAnualBrut) - n(a.importAnualBrut))
    .slice(0, 40)
    .map((r) => ({ ...r, importAnualBrut: n(r.importAnualBrut), institucio: nomDe.get(r.diputacioId) }));

  return NextResponse.json({
    desDe: desDe.toISOString().slice(0, 10),
    adjudicataris: adj.slice(0, 40).map((a) => ({ nom: a.adjudicatari, import: n(a._sum.importAdjudicacio), n: a._count, institucions: institucionsDe(a.adjudicatari!) })),
    menors: menors.map((a) => ({ nom: a.adjudicatari, import: n(a._sum.importAdjudicacio), n: a._count })),
    unaOferta: unaOferta.map((a) => ({ nom: a.adjudicatari, import: n(a._sum.importAdjudicacio), n: a._count })),
    beneficiaris: benef.filter((b) => !privats || !esEntitatPublica(b.beneficiari ?? "")).slice(0, 40).map((b) => ({ nom: b.beneficiari, import: n(b._sum.import), n: b._count })),
    retribucions,
    increments: increments.map((i) => ({ ...i, import: n(i.import), institucio: nomDe.get(i.diputacioId) })),
  });
}
