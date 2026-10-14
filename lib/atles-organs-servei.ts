/**
 * Atles — servei d'òrgans i càrrecs (servidor): detall, validacions i organigrama.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { admetDiversosPerAmbit, avaluaOrgan, nivellDeAmbit } from "./atles-organs";
import { ambitRef, dia, type CtxApi } from "./atles-api";
import { includeCarrec, vistaActivitat, vistaCarrec } from "./atles-vistes";
import type { AtlesOrganDetall } from "./atles-contracte";
import type { AmbitNode } from "./atles-ambits";
import { calcul } from "./atles-api";
import type { NivellOrganic, TipusOrganCataleg } from "./atles-model";
import { nomComplet } from "./atles-privacitat";

/** Nivells orgànics que admet cada tipus d'àmbit. */
export function nivellCompatible(nivell: string, ambitTipus: string): boolean {
  const m: Record<string, string[]> = {
    CATALUNYA: ["NACIONAL", "SECTORIAL", "EXTERIOR"],
    VEGUERIA: ["VEGUERIA"],
    DEMARCACIO: ["COMARCA"],
    MUNICIPI: ["LOCAL"],
    DISTRICTE: ["DISTRICTE", "COMARCA"],
    BARRI: ["LOCAL", "BARRI"],
    ALTRE: ["LOCAL", "COMARCA", "EXTERIOR", "SECTORIAL"],
  };
  return (m[ambitTipus] ?? []).includes(nivell);
}

/** Òrgan vigent del mateix tipus al mateix àmbit (si n'hi ha), per retornar un 409. */
export async function organVigentDuplicat(tipus: { id: string; nivell: string }, ambitId: string, excepteId?: string): Promise<{ id: string; nom: string } | null> {
  if (admetDiversosPerAmbit(tipus.nivell)) return null;
  return prisma.atlesOrgan.findFirst({
    where: { tipusId: tipus.id, ambitId, estat: { not: "DISSOLT" }, ...(excepteId ? { id: { not: excepteId } } : {}) },
    select: { id: true, nom: true },
  });
}

/** "Comitè executiu local de Vic" / "… d'Olot". */
export function nomPerDefecte(tipusNom: string, ambitNom: string): string {
  const net = ambitNom.replace(/^(el|la|els|les)\s+/i, (x) => x.toLowerCase());
  const ap = /^[aeiouàèéíòóúh]/i.test(net) && !/^(els|les)\b/i.test(net) ? "d'" : "de ";
  return `${tipusNom} ${ap}${net}`;
}

export const includeOrgan = {
  tipus: true,
  ambit: { select: { id: true, tipus: true, codi: true, nom: true } },
  ambitsCoberts: { include: { ambit: { select: { id: true, tipus: true, codi: true, nom: true } } } },
} satisfies Prisma.AtlesOrganInclude;

export async function organDetall(organId: string, api: CtxApi, opts: { historic?: boolean } = {}): Promise<AtlesOrganDetall | null> {
  const o = await prisma.atlesOrgan.findUnique({ where: { id: organId }, include: includeOrgan });
  if (!o) return null;
  const [carrecs, quadre, reunions, ultimaReunio] = await Promise.all([
    prisma.atlesCarrec.findMany({ where: { organId, ...(opts.historic ? {} : { dataFi: null }) }, include: includeCarrec, orderBy: [{ dataFi: "asc" }, { ordre: "asc" }, { createdAt: "asc" }] }),
    prisma.atlesQuadreMinim.findMany({ where: { tipusOrganId: o.tipusId } }),
    prisma.atlesActivitat.findMany({ where: { organId, tipus: "REUNIO" }, orderBy: { data: "desc" }, take: 20 }),
    prisma.atlesActivitat.findFirst({ where: { organId, tipus: "REUNIO", data: { lte: new Date() } }, orderBy: { data: "desc" }, select: { data: true } }),
  ]);
  const { ctx } = await calcul();
  const t = o.tipus;
  const tipus: TipusOrganCataleg = { id: t.id, clau: t.clau, nom: t.nom, nivell: t.nivell as NivellOrganic, minMembres: t.minMembres, maxMembres: t.maxMembres, membresImparell: t.membresImparell, mandatMesos: t.mandatMesos, maxMandats: t.maxMandats, reunioCadaDies: t.reunioCadaDies, constitueixAgrupacio: t.constitueixAgrupacio, minAfiliats: t.minAfiliats, actiu: t.actiu };
  const vigents = carrecs.filter((c) => !c.dataFi);
  const av = avaluaOrgan(
    {
      id: o.id, tipusId: o.tipusId, ambitId: o.ambitId, nom: o.nom, estat: o.estat, dataConstitucio: o.dataConstitucio, dataEleccio: o.dataEleccio, dataFiMandat: o.dataFiMandat,
      ambitsCoberts: o.ambitsCoberts.map((x) => x.ambitId),
      carrecs: vigents.map((c) => ({ id: c.id, tipusCarrecId: c.tipusCarrecId, organId: c.organId, ambitId: c.ambitId, personaId: c.personaId, estat: c.estat, dataInici: c.dataInici, dataFi: c.dataFi, vacantDes: c.vacantDes, mandatNum: c.mandatNum })),
      ultimaReunio: ultimaReunio?.data ?? null,
    },
    tipus,
    quadre,
    ctx.ix.tipusCarrec,
    new Date()
  );
  return {
    id: o.id,
    tipus: { id: t.id, clau: t.clau, nom: t.nom, nivell: t.nivell },
    ambit: ambitRef(o.ambit),
    nom: o.nom,
    estat: o.estat,
    membres: av.membres,
    salut: av.salut,
    pctObligatoris: av.pctObligatoris,
    vacantsObligatoris: av.vacantsObligatoris,
    nombreOk: av.nombreOk,
    motiuNombre: av.motiuNombre,
    fiMandat: dia(av.fiMandat),
    diesFiMandat: av.diesFiMandat,
    mandatCaducat: av.mandatCaducat,
    diesSenseReunio: av.diesSenseReunio,
    reunioVencuda: av.reunioVencuda,
    revisio: o.revisio,
    dataConstitucio: dia(o.dataConstitucio),
    dataEleccio: dia(o.dataEleccio),
    dataFiMandat: dia(o.dataFiMandat),
    mandatNum: o.mandatNum,
    actaDriveNodeId: o.actaDriveNodeId,
    organigramaId: o.organigramaId,
    notes: o.notes,
    ambitsCoberts: o.ambitsCoberts.map((x) => ambitRef(x.ambit)),
    carrecs: carrecs.map((c) => vistaCarrec(c, api.perm)),
    quadre: av.quadre,
    reunions: reunions.map((r) => vistaActivitat(r, ctx.ambits, api.perm, api.userId)),
  };
}

/** Àmbit natural on es pot assignar un càrrec territorial d'aquest tipus. */
export function carrecTerritorialPermes(nivells: ReadonlyArray<string>, ambit: AmbitNode): boolean {
  return nivells.includes(nivellDeAmbit(ambit.tipus));
}

/** Dades d'un organigrama (mòdul Organigrama) a partir dels càrrecs vigents d'un òrgan. */
export function dadesOrganigrama(organ: { nom: string; ambitNom: string; tipusNom: string }, carrecs: Array<{ id: string; carrec: string; persona: { nom: string; cognoms: string | null; anonimitzada: boolean } | null; lider: boolean }>) {
  const amplada = 220;
  const personaNodes = carrecs.map((c, i) => ({
    id: `p-${c.id}`,
    type: "persona",
    position: { x: (i - (carrecs.length - 1) / 2) * amplada, y: 220 },
    data: { nom: c.persona ? nomComplet(c.persona) : "Vacant", carrec: c.carrec, estat: c.persona ? "OCUPAT" : "VACANT", territori: organ.ambitNom },
  }));
  return {
    versio: 1,
    nodes: [
      {
        id: "organ",
        type: "organ",
        position: { x: 0, y: 0 },
        data: {
          nom: organ.nom,
          territori: organ.ambitNom,
          tipusOrgan: "EXECUTIU",
          membres: carrecs.map((c) => ({ id: c.id, nom: c.persona ? nomComplet(c.persona) : "Vacant", carrec: c.carrec, vacant: !c.persona, lider: c.lider })),
          membresPrevistos: carrecs.length,
          descripcio: organ.tipusNom,
        },
      },
      ...personaNodes,
    ],
    edges: personaNodes.map((p) => ({ id: `e-${p.id}`, source: "organ", target: p.id, data: { kind: "jerarquia" } })),
  };
}
