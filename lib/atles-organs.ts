/**
 * Atles — avaluació d'òrgans (comitès, juntes, presidències) contra el catàleg editable:
 * quadre mínim de càrrecs, nombre de membres (imparell, mínim), mandat i reunions.
 * Mòdul PUR.
 */

import { pl } from "./atles-text";
import type { CarrecDada, OrganDada, QuadreCataleg, TipusCarrecCataleg, TipusOrganCataleg } from "./atles-model";

const DIA = 86400000;

export interface CarrecQuadre {
  tipusCarrecId: string;
  clau: string;
  nom: string;
  obligatori: boolean;
  minim: number;
  maxim: number | null;
  coberts: number;
  vacants: number;
}

/** Salut de l'òrgan (capa "Comitè" del mapa). */
export type SalutOrgan = 0 | 1 | 2 | 3 | 4;
export const SALUT_ORGAN = { SENSE: 0, PROVISIONAL: 1, AMB_VACANTS: 2, COMPLET: 3, CADUCAT: 4 } as const;

export interface AvaluacioOrgan {
  organId: string;
  membres: number;
  quadre: CarrecQuadre[];
  /** Noms dels càrrecs obligatoris vacants */
  vacantsObligatoris: string[];
  /** % de places obligatòries cobertes (100 si no n'hi ha) */
  pctObligatoris: number;
  nombreOk: boolean;
  motiuNombre: string | null;
  fiMandat: Date | null;
  diesFiMandat: number | null;
  mandatCaducat: boolean;
  diesSenseReunio: number | null;
  reunioVencuda: boolean;
  salut: SalutOrgan;
}

/** Final de mandat: el desat o, si no n'hi ha, elecció/constitució + mandat del tipus. */
export function fiMandat(organ: Pick<OrganDada, "dataFiMandat" | "dataEleccio" | "dataConstitucio">, tipus: Pick<TipusOrganCataleg, "mandatMesos"> | null): Date | null {
  if (organ.dataFiMandat) return organ.dataFiMandat;
  const base = organ.dataEleccio ?? organ.dataConstitucio;
  if (!base || !tipus?.mandatMesos) return null;
  const d = new Date(base.getTime());
  d.setUTCMonth(d.getUTCMonth() + tipus.mandatMesos);
  return d;
}

const vigent = (c: CarrecDada) => !c.dataFi;
const ocupat = (c: CarrecDada) => vigent(c) && !!c.personaId && c.estat !== "VACANT" && c.estat !== "PROPOSAT";

export function avaluaOrgan(
  organ: OrganDada,
  tipus: TipusOrganCataleg | null,
  quadre: ReadonlyArray<QuadreCataleg>,
  tipusCarrec: ReadonlyMap<string, TipusCarrecCataleg>,
  avui: Date
): AvaluacioOrgan {
  const carrecs = organ.carrecs.filter(vigent);
  const persones = new Set(carrecs.filter(ocupat).map((c) => c.personaId as string));
  const membres = persones.size;
  const files = quadre.filter((q) => q.actiu && (!tipus || q.tipusOrganId === tipus.id)).sort((a, b) => a.ordre - b.ordre);
  const quadreAv: CarrecQuadre[] = files.map((q) => {
    const tc = tipusCarrec.get(q.tipusCarrecId);
    const coberts = carrecs.filter((c) => c.tipusCarrecId === q.tipusCarrecId && ocupat(c)).length;
    const minim = Math.max(q.minim, q.obligatori ? 1 : 0);
    return {
      tipusCarrecId: q.tipusCarrecId,
      clau: tc?.clau ?? q.tipusCarrecId,
      nom: tc?.nom ?? q.tipusCarrecId,
      obligatori: q.obligatori,
      minim,
      maxim: q.maxim,
      coberts,
      vacants: Math.max(0, minim - coberts),
    };
  });
  const oblig = quadreAv.filter((q) => q.obligatori || q.minim > 0);
  const places = oblig.reduce((s, q) => s + q.minim, 0);
  const cobertes = oblig.reduce((s, q) => s + Math.min(q.coberts, q.minim), 0);
  const vacantsObligatoris = oblig.filter((q) => q.vacants > 0).map((q) => q.nom);
  const pctObligatoris = places ? Math.round((cobertes / places) * 100) : 100;

  let nombreOk = true;
  let motiuNombre: string | null = null;
  if (tipus) {
    if (tipus.minMembres && membres < tipus.minMembres) {
      nombreOk = false;
      motiuNombre = `${pl(membres, "membre", "membres")} (mínim ${tipus.minMembres})`;
    } else if (tipus.maxMembres && membres > tipus.maxMembres) {
      nombreOk = false;
      motiuNombre = `${pl(membres, "membre", "membres")} (màxim ${tipus.maxMembres})`;
    } else if (tipus.membresImparell && membres > 0 && membres % 2 === 0) {
      nombreOk = false;
      motiuNombre = `${pl(membres, "membre", "membres")} (ha de ser un nombre imparell)`;
    }
  }

  const fi = fiMandat(organ, tipus);
  const diesFiMandat = fi ? Math.floor((fi.getTime() - avui.getTime()) / DIA) : null;
  const mandatCaducat = diesFiMandat !== null && diesFiMandat < 0;
  const referenciaReunio = organ.ultimaReunio ?? organ.dataConstitucio ?? organ.dataEleccio;
  const diesSenseReunio = referenciaReunio ? Math.floor((avui.getTime() - referenciaReunio.getTime()) / DIA) : null;
  const reunioVencuda = !!tipus?.reunioCadaDies && organ.estat === "CONSTITUIT" && (diesSenseReunio === null || diesSenseReunio > tipus.reunioCadaDies);

  let salut: SalutOrgan;
  if (organ.estat === "DISSOLT") salut = SALUT_ORGAN.SENSE;
  else if (mandatCaducat) salut = SALUT_ORGAN.CADUCAT;
  else if (organ.estat === "PROVISIONAL") salut = SALUT_ORGAN.PROVISIONAL;
  else if (vacantsObligatoris.length || !nombreOk) salut = SALUT_ORGAN.AMB_VACANTS;
  else salut = SALUT_ORGAN.COMPLET;

  return { organId: organ.id, membres, quadre: quadreAv, vacantsObligatoris, pctObligatoris, nombreOk, motiuNombre, fiMandat: fi, diesFiMandat, mandatCaducat, diesSenseReunio, reunioVencuda, salut };
}

/**
 * Càrrecs territorials (sense òrgan) aplicables a un nivell, amb la persona vigent o vacant.
 * Serveix per mostrar "Coordinador/a de districte: vacant" a la fitxa d'un districte.
 */
export function carrecsTerritorialsDeNivell(
  nivell: string,
  tipusCarrec: ReadonlyArray<TipusCarrecCataleg>,
  assignats: ReadonlyArray<CarrecDada>
): Array<{ tipus: TipusCarrecCataleg; carrecs: CarrecDada[]; vacant: boolean }> {
  return tipusCarrec
    .filter((t) => t.actiu && t.nivells.includes(nivell as TipusCarrecCataleg["nivells"][number]))
    .map((t) => {
      const cs = assignats.filter((c) => c.tipusCarrecId === t.id && vigent(c));
      return { tipus: t, carrecs: cs, vacant: !cs.some(ocupat) };
    });
}

/** Nivell orgànic natural d'un tipus d'àmbit (per a càrrecs territorials i tipus d'òrgan). */
export function nivellDeAmbit(tipus: string): string {
  switch (tipus) {
    case "CATALUNYA":
      return "NACIONAL";
    case "VEGUERIA":
      return "VEGUERIA";
    case "DEMARCACIO":
      return "COMARCA";
    case "MUNICIPI":
      return "LOCAL";
    case "DISTRICTE":
      return "DISTRICTE";
    case "BARRI":
      return "BARRI";
    default:
      return "LOCAL";
  }
}

/**
 * Un àmbit només pot tenir un òrgan vigent (no dissolt) de cada tipus: dos comitès
 * executius locals al mateix municipi dupliquen els càlculs d'estat i les alertes.
 * Excepció: els òrgans sectorials (clubs), que poden conviure al mateix àmbit.
 */
export function admetDiversosPerAmbit(nivell: string): boolean {
  return nivell === "SECTORIAL";
}
