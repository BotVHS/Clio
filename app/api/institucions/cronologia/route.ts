import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { WHERE_ADJUDICAT } from "@/lib/diputacions/agregats";

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/**
 * GET /api/institucions/cronologia?institucio=a,b&desDe=YYYY-MM-DD&finsA=YYYY-MM-DD&importMin=50000
 * Línia de temps unificada: actes, grans contractes, subvencions, convenis i alertes rellevants.
 */
export async function GET(req: NextRequest) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;
  const sp = new URL(req.url).searchParams;
  const slugs = sp.getAll("institucio").flatMap((v) => v.split(",")).filter(Boolean);
  const dataDe = (k: string, def: Date) => {
    const v = sp.get(k);
    return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : def;
  };
  const finsA = dataDe("finsA", new Date(Date.now() + 86400_000));
  const desDe = dataDe("desDe", new Date(finsA.getTime() - 180 * 86400_000));
  const importMin = Number(sp.get("importMin")) || 50_000;
  const dips = await prisma.diputacio.findMany({ where: slugs.length ? { slug: { in: slugs } } : { actiu: true }, select: { id: true, slug: true, nom: true, colorPrimari: true } });
  const ids = dips.map((d) => d.id);
  const inst = new Map(dips.map((d) => [d.id, d]));
  const rang = { gte: desDe, lte: finsA };

  const [actes, contractes, subvencions, convenis, alertes] = await Promise.all([
    prisma.diputacioActa.findMany({ where: { diputacioId: { in: ids }, data: rang }, orderBy: { data: "desc" }, take: 80, select: { id: true, diputacioId: true, titol: true, data: true, organ: true, resum: true, tipusDocument: true } }),
    prisma.diputacioLicitacio.findMany({ where: { diputacioId: { in: ids }, ...WHERE_ADJUDICAT, dataAdjudicacio: rang, importAdjudicacio: { gte: importMin } }, orderBy: { dataAdjudicacio: "desc" }, take: 120, select: { id: true, diputacioId: true, objecte: true, adjudicatari: true, importAdjudicacio: true, dataAdjudicacio: true, procediment: true } }),
    prisma.diputacioSubvencio.findMany({ where: { diputacioId: { in: ids }, dataConcessio: rang, import: { gte: Math.round(importMin / 2) } }, orderBy: { dataConcessio: "desc" }, take: 120, select: { id: true, diputacioId: true, convocatoria: true, beneficiari: true, import: true, dataConcessio: true } }),
    prisma.diputacioConveni.findMany({ where: { diputacioId: { in: ids }, dataSignatura: rang }, orderBy: { dataSignatura: "desc" }, take: 60, select: { id: true, diputacioId: true, titol: true, aportacio: true, dataSignatura: true } }),
    prisma.institucioAlerta.findMany({ where: { diputacioId: { in: ids }, data: rang, severitat: { in: ["ALTA", "MITJANA"] }, estat: { not: "DESCARTADA" } }, orderBy: { data: "desc" }, take: 80, select: { id: true, diputacioId: true, titol: true, severitat: true, data: true, import: true, regla: true } }),
  ]);
  const ev = [
    ...actes.map((a) => ({ tipus: "acta", id: a.id, data: a.data, titol: a.titol ?? a.organ, detall: a.resum, import: null, institucio: inst.get(a.diputacioId), ruta: `/institucions/diputacions/${inst.get(a.diputacioId)?.slug}/actes/${a.id}` })),
    ...contractes.map((c) => ({ tipus: "licitacio", id: c.id, data: c.dataAdjudicacio!, titol: c.objecte, detall: [c.adjudicatari, c.procediment].filter(Boolean).join(" · "), import: n(c.importAdjudicacio), institucio: inst.get(c.diputacioId), ruta: `/institucions/diputacions/${inst.get(c.diputacioId)?.slug}/licitacions?id=${c.id}` })),
    ...subvencions.map((s) => ({ tipus: "subvencio", id: s.id, data: s.dataConcessio!, titol: s.convocatoria ?? "Subvenció", detall: s.beneficiari, import: n(s.import), institucio: inst.get(s.diputacioId), ruta: `/institucions/diputacions/${inst.get(s.diputacioId)?.slug}/subvencions?id=${s.id}` })),
    ...convenis.map((c) => ({ tipus: "conveni", id: c.id, data: c.dataSignatura!, titol: c.titol, detall: null, import: n(c.aportacio), institucio: inst.get(c.diputacioId), ruta: `/institucions/diputacions/${inst.get(c.diputacioId)?.slug}/convenis?id=${c.id}` })),
    ...alertes.map((a) => ({ tipus: "alerta", id: a.id, data: a.data!, titol: a.titol, detall: `${a.severitat} · ${a.regla}`, import: n(a.import), institucio: inst.get(a.diputacioId), ruta: `/institucions/alertes?id=${a.id}` })),
  ].sort((a, b) => b.data.getTime() - a.data.getTime());
  return NextResponse.json({ desDe: desDe.toISOString().slice(0, 10), finsA: finsA.toISOString().slice(0, 10), items: ev.slice(0, 300) });
}
