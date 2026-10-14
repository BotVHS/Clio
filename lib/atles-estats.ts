/**
 * Atles — estat d'implantació CALCULAT a partir de les dades + override manual (PUR).
 *
 * L'escala i els criteris són un catàleg editable (AtlesEstatImplantacio): l'estat
 * calculat d'un àmbit és el de més ordre (actiu) que compleix TOTS els seus criteris.
 * L'override manual (AtlesImplantacio.estatManualId, amb motiu) preval; si les dades
 * indiquen un estat superior a l'override, es retorna un suggeriment (mai un canvi
 * automàtic).
 */

import { reglaParitat, validaLlista, type ReglaParitat } from "./atles-candidatura";
import { pl } from "./atles-text";
import { poblacioLOREG } from "./atles-model";
import { avaluaOrgan, type AvaluacioOrgan } from "./atles-organs";
import type {
  CandidaturaDada,
  CarrecDada,
  CriteriEstat,
  DadesAtles,
  EstatCataleg,
  OrganDada,
  RegidorDada,
  TipusCarrecCataleg,
  TipusOrganCataleg,
} from "./atles-model";

const DIA = 86400000;

/** Índexs per àmbit construïts una sola vegada per instantània. */
export interface IndexAtles {
  dades: DadesAtles;
  tipusOrgan: Map<string, TipusOrganCataleg>;
  tipusCarrec: Map<string, TipusCarrecCataleg>;
  tipusCarrecPerClau: Map<string, TipusCarrecCataleg>;
  estatsActius: EstatCataleg[];
  estatPerClau: Map<string, EstatCataleg>;
  /** Òrgans no dissolts per àmbit (inclou els àmbits coberts per agrupacions) */
  organsPerAmbit: Map<string, OrganDada[]>;
  avaluacions: Map<string, AvaluacioOrgan>;
  carrecsPerAmbit: Map<string, CarrecDada[]>;
  candidaturaPerAmbit: Map<string, CandidaturaDada>;
  regidorsPerAmbit: Map<string, RegidorDada[]>;
  poblacio: Map<string, number | null>;
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const a = m.get(k);
  if (a) a.push(v);
  else m.set(k, [v]);
}

export function indexa(dades: DadesAtles): IndexAtles {
  const tipusOrgan = new Map(dades.cataleg.tipusOrgan.map((t) => [t.id, t]));
  const tipusCarrec = new Map(dades.cataleg.tipusCarrec.map((t) => [t.id, t]));
  const tipusCarrecPerClau = new Map(dades.cataleg.tipusCarrec.map((t) => [t.clau, t]));
  const estatsActius = dades.cataleg.estats.filter((e) => e.actiu).sort((a, b) => a.ordre - b.ordre);
  const estatPerClau = new Map(dades.cataleg.estats.map((e) => [e.clau, e]));
  const organsPerAmbit = new Map<string, OrganDada[]>();
  const avaluacions = new Map<string, AvaluacioOrgan>();
  for (const o of dades.organs) {
    if (o.estat === "DISSOLT") continue;
    push(organsPerAmbit, o.ambitId, o);
    for (const a of o.ambitsCoberts) if (a !== o.ambitId) push(organsPerAmbit, a, o);
    const t = tipusOrgan.get(o.tipusId) ?? null;
    avaluacions.set(o.id, avaluaOrgan(o, t, dades.cataleg.quadre.filter((q) => q.tipusOrganId === o.tipusId), tipusCarrec, dades.avui));
  }
  const carrecsPerAmbit = new Map<string, CarrecDada[]>();
  for (const c of dades.carrecsTerritorials) if (c.ambitId && !c.dataFi) push(carrecsPerAmbit, c.ambitId, c);
  const candidaturaPerAmbit = new Map(dades.candidatures.map((c) => [c.ambitId, c]));
  const regidorsPerAmbit = new Map<string, RegidorDada[]>();
  for (const r of dades.regidors) if (r.estat !== "BAIXA" && !r.dataBaixa) push(regidorsPerAmbit, r.ambitId, r);
  // Població a efectes de la LOREG (paràmetre llista.poblacioLegal o, si no, la del territori)
  const poblacio = new Map(dades.ambits.map((a) => [a.id, poblacioLOREG(dades.parametres, a.id, a.poblacio)]));
  return { dades, tipusOrgan, tipusCarrec, tipusCarrecPerClau, estatsActius, estatPerClau, organsPerAmbit, avaluacions, carrecsPerAmbit, candidaturaPerAmbit, regidorsPerAmbit, poblacio };
}

/** Indicadors d'un àmbit (base de l'estat, de les capes i de les alertes). */
export interface IndicadorsAmbit {
  contactes: number;
  afiliats: number;
  joves: number;
  responsable: boolean;
  diesActivitat: number | null;
  /** Òrgan que constitueix agrupació (constituït) */
  organConstituit: boolean;
  quadreComplet: boolean;
  /** Òrgan principal (per a la capa): el de més salut que constitueix agrupació, o qualsevol */
  organPrincipal: { id: string; salut: number; pctObligatoris: number; vacantsObligatoris: string[] } | null;
  capDeLlista: boolean;
  capConfirmat: boolean;
  llistaCompleta: boolean;
  pctLlista: number;
  titulars: number;
  ple: number;
  regidors: number;
  govern: boolean;
  alcaldia: boolean;
}

export function indicadors(ix: IndexAtles, ambitId: string): IndicadorsAmbit {
  const d = ix.dades;
  const per = d.persones.get(ambitId);
  const rec = d.recomptes.get(ambitId);
  const joves = d.joves.get(ambitId) ?? 0;
  const afiliatsBase = Math.max(per?.afiliats ?? 0, rec?.afiliats ?? 0);
  const afiliats = afiliatsBase + (d.parametres.comptarJovesComAfiliats ? joves : 0);
  const contactes = Math.max(per?.total ?? 0, (rec?.contactes ?? 0) + (rec?.simpatitzants ?? 0) + afiliatsBase) + joves;
  const responsable = (ix.carrecsPerAmbit.get(ambitId) ?? []).some((c) => {
    const t = ix.tipusCarrec.get(c.tipusCarrecId);
    return t?.categoria === "TERRITORIAL" && !!c.personaId && c.estat !== "VACANT" && c.estat !== "PROPOSAT";
  });
  const ultima = d.activitat.get(ambitId);
  const diesActivitat = ultima ? Math.floor((d.avui.getTime() - ultima.getTime()) / DIA) : null;

  const organs = ix.organsPerAmbit.get(ambitId) ?? [];
  let organConstituit = false;
  let quadreComplet = false;
  let principal: IndicadorsAmbit["organPrincipal"] = null;
  let pesPrincipal = -1;
  // Preferència: òrgans que constitueixen agrupació; dins d'aquests, complet > amb vacants > caducat > provisional
  const pesSalut = [0, 1, 3, 4, 2];
  for (const o of organs) {
    const t = ix.tipusOrgan.get(o.tipusId);
    const av = ix.avaluacions.get(o.id);
    if (!av) continue;
    const agrup = !!t?.constitueixAgrupacio;
    if (agrup && o.estat === "CONSTITUIT") {
      organConstituit = true;
      if (av.vacantsObligatoris.length === 0 && av.nombreOk) quadreComplet = true;
    }
    const pes = (agrup ? 10 : 0) + pesSalut[av.salut];
    if (pes > pesPrincipal) {
      pesPrincipal = pes;
      principal = { id: o.id, salut: av.salut, pctObligatoris: av.pctObligatoris, vacantsObligatoris: av.vacantsObligatoris };
    }
  }

  const cand = ix.candidaturaPerAmbit.get(ambitId);
  const pob = ix.poblacio.get(ambitId) ?? null;
  let llistaCompleta = false, pctLlista = 0, titulars = 0, ple = 0;
  if (cand) {
    const v = validaLlista(cand.candidats, pob, { regla: reglaDeEleccio(d), taulaSuplents: d.parametres.suplentsRecomanats });
    llistaCompleta = v.completa;
    pctLlista = v.pctCompletesa;
    titulars = v.titulars;
    ple = v.mida.ple;
  }
  const regs = ix.regidorsPerAmbit.get(ambitId) ?? [];
  return {
    contactes,
    afiliats,
    joves,
    responsable,
    diesActivitat,
    organConstituit,
    quadreComplet,
    organPrincipal: principal,
    capDeLlista: !!cand?.capDeLlistaId,
    capConfirmat: !!cand?.capDeLlistaId && cand.capConfirmat,
    llistaCompleta,
    pctLlista,
    titulars,
    ple,
    regidors: regs.length,
    govern: regs.some((r) => r.govern),
    alcaldia: regs.some((r) => r.tipusCarrecClau === "ALCALDE"),
  };
}

/** Regla de paritat efectiva: la de l'elecció o, si no en té, la dels paràmetres. */
export function reglaDeEleccio(d: Pick<DadesAtles, "eleccio" | "parametres">): ReglaParitat {
  return d.eleccio?.reglaParitat ? reglaParitat({ ...d.parametres.reglaParitat, ...(d.eleccio.reglaParitat as object) }) : d.parametres.reglaParitat;
}

export function compleixCriteri(c: CriteriEstat, ind: IndicadorsAmbit): boolean {
  const v = typeof c.valor === "number" ? c.valor : 1;
  switch (c.criteri) {
    case "SEMPRE":
      return true;
    case "CONTACTES_MIN":
      return ind.contactes >= v;
    case "AFILIATS_MIN":
      return ind.afiliats >= v;
    case "MILITANTS_JOVES_MIN":
      return ind.joves >= v;
    case "RESPONSABLE":
      return ind.responsable;
    case "ACTIVITAT_DIES":
      return ind.diesActivitat !== null && ind.diesActivitat <= v;
    case "ORGAN_CONSTITUIT":
      return ind.organConstituit;
    case "QUADRE_COMPLET":
      return ind.quadreComplet;
    case "CAP_DE_LLISTA":
      return ind.capDeLlista;
    case "CAP_CONFIRMAT":
      return ind.capConfirmat;
    case "LLISTA_COMPLETA":
      return ind.llistaCompleta;
    case "REGIDORS_MIN":
      return ind.regidors >= v;
    case "GOVERN":
      return ind.govern;
    case "ALCALDIA":
      return ind.alcaldia;
    default:
      return false;
  }
}

/**
 * Estat calculat: el de més ordre que compleix tots els criteris (o el més baix). Un estat
 * sense criteris només es pot fixar a mà (si no, `[].every` el donaria sempre per assolit).
 */
export function calculaEstat(ind: IndicadorsAmbit, estatsActius: ReadonlyArray<EstatCataleg>): EstatCataleg | null {
  let millor: EstatCataleg | null = null;
  for (const e of estatsActius) {
    const criteris = Array.isArray(e.criteris) ? e.criteris : [];
    if (criteris.length > 0 && criteris.every((c) => compleixCriteri(c, ind)) && (!millor || e.ordre > millor.ordre)) millor = e;
  }
  return millor ?? estatsActius[0] ?? null;
}

export interface EstatEfectiu {
  estat: EstatCataleg | null;
  calculat: EstatCataleg | null;
  manual: boolean;
  /** Suggeriment quan les dades indiquen un estat superior a l'override */
  suggeriment: string | null;
}

export function estatEfectiu(ix: IndexAtles, ambitId: string, ind?: IndicadorsAmbit): EstatEfectiu {
  const i = ind ?? indicadors(ix, ambitId);
  const calculat = calculaEstat(i, ix.estatsActius);
  const impl = ix.dades.implantacions.get(ambitId);
  const manual = impl?.estatManualClau ? ix.estatPerClau.get(impl.estatManualClau) ?? null : null;
  if (manual) {
    const sug = calculat && calculat.ordre > manual.ordre ? `Les dades indiquen «${calculat.nom}» (estat fixat a mà: «${manual.nom}»)` : null;
    return { estat: manual, calculat, manual: true, suggeriment: sug };
  }
  return { estat: calculat, calculat, manual: false, suggeriment: null };
}

/** Criteris d'un estat amb text llegible (per a la configuració i la fitxa). */
export function descriuCriteri(c: CriteriEstat): string {
  const v = c.valor ?? 1;
  const t: Record<string, string> = {
    SEMPRE: "Sempre",
    CONTACTES_MIN: `Almenys ${pl(v, "contacte", "contactes")}`,
    AFILIATS_MIN: `Almenys ${pl(v, "afiliat", "afiliats")}`,
    MILITANTS_JOVES_MIN: `Almenys ${pl(v, "militant jove", "militants joves")}`,
    RESPONSABLE: "Responsable o coordinador/a designat",
    ACTIVITAT_DIES: v === 1 ? "Activitat en el darrer dia" : `Activitat en els darrers ${v} dies`,
    ORGAN_CONSTITUIT: "Comitè executiu constituït",
    QUADRE_COMPLET: "Càrrecs obligatoris coberts",
    CAP_DE_LLISTA: "Cap de llista designat",
    CAP_CONFIRMAT: "Cap de llista confirmat",
    LLISTA_COMPLETA: "Llista completa amb paritat",
    REGIDORS_MIN: `Almenys ${pl(v, "regidor", "regidors")}`,
    GOVERN: "Participa al govern municipal",
    ALCALDIA: "Alcaldia",
  };
  return t[c.criteri] ?? c.criteri;
}
