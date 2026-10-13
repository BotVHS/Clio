/**
 * GET /api/public/dia-d/coord/cobertura — cobertura de l'àmbit del coordinador per col·legi i
 * mesa (estat, interventors amb hora de check-in, incidències obertes i estat de l'acta).
 * Telèfons no inclosos: el coordinador truca des de la cua (tel: amb el contacte del jo).
 */
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { json } from "@/lib/diad";
import { filtreMesesAmbit, requireActorDiaD } from "@/lib/diad-acces";
import { codiMesa, estatCoberturaMeses } from "@/lib/diad-core";
import { etiquetaAmbit } from "@/lib/diad-territori";
import type { CoberturaCoordResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const r = await requireActorDiaD(req, { nomesCoordinadors: true });
  if (!r.ok) return r.response;
  const a = r.actor;
  const filtre = filtreMesesAmbit(a);
  const where: Prisma.DiaDMesaWhereInput = { eleccioId: a.eleccioId, ...(filtre ?? {}) };
  const meses = await prisma.diaDMesa.findMany({ where, include: { colegi: { select: { id: true, nom: true, municipiIne: true } } }, take: 5000, orderBy: [{ municipiIne: "asc" }, { districte: "asc" }, { seccio: "asc" }, { mesa: "asc" }] });
  const ids = meses.map((m) => m.id);
  const [assignacions, incidencies, actes] = await Promise.all([
    prisma.diaDAssignacio.findMany({ where: { mesaId: { in: ids }, rol: { not: "COORDINADOR" } }, select: { id: true, personaId: true, rol: true, mesaId: true, colegiId: true, torn: true, persona: { select: { nom: true } } } }),
    prisma.diaDIncidencia.groupBy({ by: ["mesaId"], where: { mesaId: { in: ids }, estat: { in: ["OBERTA", "PRESA", "EN_CURS"] } }, _count: { _all: true } }),
    prisma.diaDActa.findMany({ where: { mesaId: { in: ids } }, orderBy: { createdAt: "desc" }, select: { mesaId: true, estat: true } }),
  ]);
  const checkins = assignacions.length ? await prisma.diaDCheckin.findMany({ where: { assignacioId: { in: assignacions.map((x) => x.id) } }, select: { assignacioId: true, tipus: true, at: true }, orderBy: { at: "desc" } }) : [];
  const cob = estatCoberturaMeses(meses, assignacions, checkins);
  const incDe = new Map(incidencies.map((g) => [g.mesaId, g._count._all]));
  const actaDe = new Map<string, (typeof actes)[number]["estat"]>();
  for (const x of actes) if (!actaDe.has(x.mesaId)) actaDe.set(x.mesaId, x.estat);
  const colegis = new Map<string, CoberturaCoordResposta["colegis"][number]>();
  let senseColegi = 0;
  for (const m of meses) {
    if (!m.colegi) {
      senseColegi++;
      continue;
    }
    const c = colegis.get(m.colegi.id) ?? { id: m.colegi.id, nom: m.colegi.nom, municipiIne: m.colegi.municipiIne, meses: [] };
    const est = cob.get(m.id)!;
    c.meses.push({
      id: m.id,
      codi: codiMesa(m),
      estat: est.estat,
      prioritaria: m.prioritaria,
      interventors: assignacions
        .filter((x) => x.mesaId === m.id)
        .map((x) => ({ nom: x.persona.nom, checkinAt: checkins.find((c) => c.assignacioId === x.id && (c.tipus === "ARRIBADA" || c.tipus === "RELLEU"))?.at.toISOString() ?? null })),
      incidenciesObertes: incDe.get(m.id) ?? 0,
      actaEstat: actaDe.get(m.id) ?? null,
    });
    colegis.set(m.colegi.id, c);
  }
  const estats = Array.from(cob.values());
  const colegisAmbits = new Map((await prisma.diaDColegi.findMany({ where: { id: { in: a.ambits.map((x) => x.colegiId).filter((x): x is string => !!x) } }, select: { id: true, nom: true } })).map((c) => [c.id, c.nom]));
  return json<CoberturaCoordResposta>({
    generatAt: new Date().toISOString(),
    ambits: a.ambits.map((x) => ({ ...x, etiqueta: etiquetaAmbit(x, x.colegiId ? colegisAmbits.get(x.colegiId) : null) })),
    kpis: {
      meses: meses.length,
      ambInterventor: estats.filter((c) => c.estat !== "SENSE_INTERVENTOR").length,
      cobertes: estats.filter((c) => c.estat === "COBERTA").length,
      senseInterventor: estats.filter((c) => c.estat === "SENSE_INTERVENTOR").length,
      prioritariesSenseInterventor: meses.filter((m) => m.prioritaria && cob.get(m.id)?.estat === "SENSE_INTERVENTOR").length,
    },
    colegis: Array.from(colegis.values()).sort((x, y) => x.meses.filter((m) => m.estat === "SENSE_INTERVENTOR").length < y.meses.filter((m) => m.estat === "SENSE_INTERVENTOR").length ? 1 : -1),
    mesesSenseColegi: senseColegi,
  });
}
