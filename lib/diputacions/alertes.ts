/**
 * Execució dels detectors d'alertes (alertes-core.ts) sobre les dades d'una
 * institució i persistència a InstitucioAlerta, conservant l'estat de revisió
 * (DESTACADA/REVISADA/DESCARTADA) i la redacció IA de les alertes existents.
 */

import { prisma } from "@/lib/prisma";
import type { Diputacio, Prisma } from "@prisma/client";
import {
  detectaAdjudicatarisRecurrents, detectaConcentracioSubvencions, detectaDespesaTematica, detectaDesviacionsPressupost,
  detectaFragmentacio, detectaIncrementsRetribucio, detectaLicitadorUnic, detectaMenorsLlindar, detectaModificacions,
  detectaSensePublicitat, type AlertaCandidata, type ElementDespesa,
} from "./alertes-core";
import { categoriesDe, getConfig } from "./config";

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function candidatesAlertes(dip: Diputacio): Promise<AlertaCandidata[]> {
  const config = await getConfig();
  const llindars = { menor: config.llindarMenor, menorObres: config.llindarMenorObres };
  const [licit, retrib, subv, convenis, caps] = await Promise.all([
    prisma.diputacioLicitacio.findMany({
      where: { diputacioId: dip.id },
      select: { id: true, font: true, estat: true, objecte: true, adjudicatari: true, nifAdjudicatari: true, importAdjudicacio: true, importSenseIva: true, ofertesRebudes: true, procediment: true, tipusContracte: true, codiCpv: true, dataAdjudicacio: true },
    }),
    prisma.diputacioRetribucio.findMany({ where: { diputacioId: dip.id }, select: { id: true, any: true, nom: true, carrec: true, importAnualBrut: true } }),
    prisma.diputacioSubvencio.findMany({ where: { diputacioId: dip.id }, select: { id: true, beneficiari: true, nifBeneficiari: true, import: true, any: true, convocatoria: true, objecte: true, dataConcessio: true } }),
    prisma.diputacioConveni.findMany({ where: { diputacioId: dip.id }, select: { id: true, titol: true, objecte: true, aportacio: true, dataSignatura: true, signants: true } }),
    prisma.diputacioPressupost.findMany({
      where: { diputacioId: dip.id, tipusPartida: "D", classificacioTipus: "economica", nivell: 1 },
      select: { anyExercici: true, fase: true, classificacioCodi: true, concepte: true, import: true },
    }),
  ]);
  const contractes = licit.map((l) => ({ ...l, importAdjudicacio: n(l.importAdjudicacio), importSenseIva: n(l.importSenseIva) }));
  const subvencions = subv.map((s) => ({ ...s, import: n(s.import) }));
  const elements: ElementDespesa[] = [
    ...subvencions.map((s) => ({ tipus: "subvencio" as const, id: s.id, text: `${s.convocatoria ?? ""} ${s.objecte ?? ""} ${s.beneficiari ?? ""}`, import: s.import, any: s.any, entitat: s.beneficiari, data: s.dataConcessio })),
    ...contractes.filter((c) => c.font === "PSCP" ? ["Adjudicació", "Formalització", "Execució"].includes(c.estat ?? "") : c.estat === "menor").map((c) => ({
      tipus: "licitacio" as const, id: c.id, text: `${c.objecte} ${c.adjudicatari ?? ""}`, import: c.importAdjudicacio, any: c.dataAdjudicacio?.getUTCFullYear() ?? null, entitat: c.adjudicatari, data: c.dataAdjudicacio,
    })),
    ...convenis.map((c) => ({ tipus: "conveni" as const, id: c.id, text: `${c.titol} ${c.objecte ?? ""}`, import: n(c.aportacio), any: c.dataSignatura?.getUTCFullYear() ?? null, entitat: null, data: c.dataSignatura })),
  ];
  return [
    ...detectaFragmentacio(dip.id, contractes, llindars),
    ...detectaMenorsLlindar(dip.id, contractes, llindars),
    ...detectaAdjudicatarisRecurrents(dip.id, contractes),
    ...detectaLicitadorUnic(dip.id, contractes),
    ...detectaSensePublicitat(dip.id, contractes),
    ...detectaModificacions(dip.id, contractes),
    ...detectaIncrementsRetribucio(dip.id, retrib.map((r) => ({ ...r, importAnualBrut: n(r.importAnualBrut) }))),
    ...detectaConcentracioSubvencions(dip.id, subvencions),
    ...detectaDespesaTematica(dip.id, elements, categoriesDe(config)),
    ...detectaDesviacionsPressupost(dip.id, caps.map((c) => ({ ...c, import: Number(c.import) }))),
  ];
}

/** Recalcula i desa les alertes deterministes d'una institució. */
export async function actualitzaAlertes(dip: Diputacio): Promise<{ noves: number; actualitzades: number; eliminades: number }> {
  const cands = await candidatesAlertes(dip);
  const existents = await prisma.institucioAlerta.findMany({ where: { diputacioId: dip.id, regla: { not: "ACTA_IA" } }, select: { id: true, clau: true, estat: true } });
  const perClau = new Map(existents.map((e) => [e.clau, e]));
  let noves = 0, actualitzades = 0;
  for (const c of cands) {
    const data = {
      regla: c.regla, severitat: c.severitat, titol: c.titol.slice(0, 300), descripcio: c.descripcio, import: c.import, data: c.data,
      entitat: c.entitat?.slice(0, 300) ?? null, refs: c.refs as unknown as Prisma.InputJsonValue, dades: c.dades as Prisma.InputJsonValue,
    };
    if (perClau.has(c.clau)) {
      await prisma.institucioAlerta.update({ where: { clau: c.clau }, data });
      actualitzades++;
    } else {
      await prisma.institucioAlerta.create({ data: { diputacioId: dip.id, clau: c.clau, ...data } });
      noves++;
    }
  }
  // Alertes noves que ja no es compleixen (dades corregides a la font): fora
  const vigents = new Set(cands.map((c) => c.clau));
  const obsoletes = existents.filter((e) => !vigents.has(e.clau) && e.estat === "NOVA").map((e) => e.id);
  if (obsoletes.length) await prisma.institucioAlerta.deleteMany({ where: { id: { in: obsoletes } } });
  return { noves, actualitzades, eliminades: obsoletes.length };
}
