/**
 * Fixture de dades de l'Atles per als tests de lògica pura (no és un test).
 * Usa els àmbits oficials reals i el catàleg per defecte (atles-defaults.json).
 */
import { ambitsOficials } from "@/lib/atles-territori";
import { catalegPerDefecte } from "@/lib/atles-defaults";
import { PARAMETRES_PER_DEFECTE, type DadesAtles, type OrganDada, type CarrecDada, type CandidaturaDada, type RegidorDada } from "@/lib/atles-model";
import type { PermisosAtlesEfectius } from "@/lib/atles-privacitat";

export const AVUI = new Date("2026-10-13T12:00:00Z");
export const dies = (n: number) => new Date(AVUI.getTime() + n * 86400000);

export function dadesBuides(overrides: Partial<DadesAtles> = {}): DadesAtles {
  return {
    avui: AVUI,
    ambits: ambitsOficials(),
    cataleg: catalegPerDefecte(),
    parametres: { ...PARAMETRES_PER_DEFECTE },
    implantacions: new Map(),
    persones: new Map(),
    recomptes: new Map(),
    joves: new Map(),
    activitat: new Map(),
    organs: [],
    carrecsTerritorials: [],
    eleccio: { id: "e27", tipus: "MUNICIPALS", nom: "Municipals 2027", data: new Date("2027-05-23T00:00:00Z"), dataConvocatoria: null, reglaParitat: null, calendari: null },
    candidatures: [],
    regidors: [],
    personesInfo: new Map(),
    objectius: [],
    resultats: new Map(),
    estatAnterior: new Map(),
    qualitat: { personesSenseAmbit: 0, jovesSenseIne: 0 },
    representantsGenerals: 0,
    ...overrides,
  };
}

let seq = 0;
export function carrec(tipusClau: string, personaId: string | null, extra: Partial<CarrecDada> = {}): CarrecDada {
  return { id: `c${++seq}`, tipusCarrecId: `def:${tipusClau}`, organId: null, ambitId: null, personaId, estat: personaId ? "OCUPAT" : "VACANT", dataInici: null, dataFi: null, vacantDes: null, mandatNum: null, ...extra };
}

export function organ(tipusClau: string, ambitId: string, carrecs: CarrecDada[], extra: Partial<OrganDada> = {}): OrganDada {
  const id = extra.id ?? `o${++seq}`;
  return { id, tipusId: `def:${tipusClau}`, ambitId, nom: `${tipusClau} ${ambitId}`, estat: "CONSTITUIT", dataConstitucio: dies(-100), dataEleccio: dies(-100), dataFiMandat: null, ambitsCoberts: [], ultimaReunio: dies(-10), ...extra, carrecs: carrecs.map((c) => ({ ...c, organId: id })) };
}

/** Comitè executiu local complet i imparell (3 membres). */
export function comiteComplet(ambitId: string, prefix = ambitId): OrganDada {
  return organ("COMITE_EXECUTIU_LOCAL", ambitId, [carrec("PRESIDENT", `${prefix}-p1`), carrec("SECRETARI", `${prefix}-p2`), carrec("TRESORER", `${prefix}-p3`)]);
}

export function candidatura(ambitId: string, n: number, extra: Partial<CandidaturaDada> = {}): CandidaturaDada {
  return {
    id: `cand-${ambitId}`,
    ambitId,
    estatClau: "ESBORRANY",
    capDeLlistaId: n > 0 ? `${ambitId}-k1` : null,
    capConfirmat: true,
    primaries: null,
    dataDesignacio: null,
    candidats: Array.from({ length: n }, (_, i) => ({ id: `cd-${ambitId}-${i}`, personaId: `${ambitId}-k${i + 1}`, ordre: i + 1, suplent: false, sexe: i % 2 ? "H" : "D", estat: "CONFIRMAT" as const, acceptacioSignada: true, elegibilitatVerificada: true, excepcioMilitancia: false })),
    ...extra,
  };
}

export function regidor(ambitId: string, extra: Partial<RegidorDada> = {}): RegidorDada {
  return { id: `r${++seq}`, ambitId, personaId: null, nom: "Regidor/a", tipusCarrecClau: "REGIDOR", govern: false, estat: "ACTIU", mandatNum: 1, dataBaixa: null, ...extra };
}

export const PERM_TOT: PermisosAtlesEfectius = { atles: "EDIT", organs: "EDIT", candidatures: "EDIT", persones: "EDIT", importar: true, exportar: true, configuracio: true };
export const PERM_BASIC: PermisosAtlesEfectius = { atles: "VIEW", organs: "NONE", candidatures: "NONE", persones: "NONE", importar: false, exportar: false, configuracio: false };
