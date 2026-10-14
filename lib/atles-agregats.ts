/**
 * Atles — files per unitat (mapa i taula), agregats per comarca/vegueria/demarcació/
 * districte i KPI. Mòdul PUR: rep el context de càlcul i les alertes ja calculades.
 */

import { clauGeo } from "./atles-ambits";
import { ajustosCalendari, calculaCalendari, diesEntre } from "./atles-calendari";
import { midaLlista } from "./atles-candidatura";
import type {
  AtlesAgregat,
  AtlesEstatCandidaturaRef,
  AtlesEstatRef,
  AtlesFilaTaula,
  AtlesKpi,
  AtlesMapaFila,
  AtlesNivellAgregat,
} from "./atles-contracte";
import { alertesPerAmbit, type Alerta } from "./atles-alertes";
import type { EstatCataleg } from "./atles-model";
import { progresObjectiu } from "./atles-objectius";
import { comptador, comptadorMapa, personaRef, type PermisosAtlesEfectius, type PersonaMinima } from "./atles-privacitat";
import { estatDe, indicadorsDe, type ContextAtles } from "./atles-resum";
import { potVeure as abastPotVeure, type AbastAtles } from "./atles-ambits";

export const estatRef = (e: EstatCataleg | null | undefined): AtlesEstatRef | null =>
  e ? { clau: e.clau, nom: e.nom, ordre: e.ordre, color: e.color, presencia: e.presencia } : null;

export interface OpcionsVista {
  perm: PermisosAtlesEfectius;
  abast: AbastAtles;
  alertes: ReadonlyArray<Alerta>;
  /** Puntuació del radar per àmbit */
  radar?: ReadonlyMap<string, number>;
  /** Noms de persones (caps de llista) disponibles */
  persones?: ReadonlyMap<string, PersonaMinima>;
  /** Noms de comarca per codi */
  nomComarca?: (codi: string | null | undefined) => string | null;
}

/** Unitats visibles al mapa: municipis + districtes i barris de BCN (+ personalitzats). */
export function unitatsMapa(ctx: ContextAtles): string[] {
  return ctx.unitats.filter((id) => {
    const t = ctx.ambits.get(id)?.tipus;
    return t === "MUNICIPI" || t === "DISTRICTE" || t === "BARRI";
  });
}

function estatObjectius(ctx: ContextAtles, ambitId: string): 0 | 1 | 2 | 3 {
  const os = ctx.ix.dades.objectius.filter((o) => o.ambitId === ambitId);
  if (!os.length) return 0;
  const ps = os.map((o) => progresObjectiu(ctx, o));
  if (ps.some((p) => p.vencut)) return 3;
  if (ps.every((p) => p.assolit)) return 2;
  return 1;
}

const prioritatNum = { ALTA: 1, MITJANA: 2, BAIXA: 3 } as const;

/** Files compactes del mapa. */
export function filesMapa(ctx: ContextAtles, o: OpcionsVista): AtlesMapaFila[] {
  const estats = ctx.ix.estatsActius;
  const idxEstat = new Map(estats.map((e, i) => [e.clau, i]));
  const estatsCand = ctx.ix.dades.cataleg.estatsCandidatura.filter((e) => e.actiu).sort((a, b) => a.ordre - b.ordre);
  const idxCand = new Map(estatsCand.map((e, i) => [e.clau, i]));
  const perAmbit = alertesPerAmbit(o.alertes);
  const llindar = ctx.ix.dades.parametres.llindarComptadors;
  const veuMilitancia = potVeureMilitancia(o.perm);
  return unitatsMapa(ctx).map((id): AtlesMapaFila => {
    const clau = clauGeo(id);
    if (!abastPotVeure(o.abast, id)) return [clau, -1, 0, 0, 0, -1, 0, 0, 0, -1, 0, 0, -1, -1, 0, 0, -1, 0, 0, -1, 1];
    const ind = indicadorsDe(ctx, id);
    const est = estatDe(ctx, id);
    const impl = ctx.ix.dades.implantacions.get(id);
    const cand = ctx.ix.candidaturaPerAmbit.get(id);
    const al = perAmbit.get(id);
    const res = ctx.ix.dades.resultats.get(id);
    const ple = ind.ple || midaLlista(ctx.ix.poblacio.get(id) ?? null).ple;
    return [
      clau,
      est.estat ? idxEstat.get(est.estat.clau) ?? -1 : -1,
      est.manual ? 1 : 0,
      impl?.prioritat ? prioritatNum[impl.prioritat] : 0,
      ind.capConfirmat ? 2 : ind.capDeLlista ? 1 : 0,
      cand ? idxCand.get(cand.estatClau) ?? -1 : -1,
      ind.pctLlista,
      ple,
      (ind.organPrincipal?.salut ?? 0) as 0 | 1 | 2 | 3 | 4,
      ind.organPrincipal ? ind.organPrincipal.pctObligatoris : -1,
      ind.regidors,
      ind.alcaldia ? 2 : ind.govern ? 1 : 0,
      veuMilitancia ? comptadorMapa(ind.joves, llindar, o.perm) : -1,
      veuMilitancia ? comptadorMapa(ind.afiliats, llindar, o.perm) : -1,
      al?.n ?? 0,
      (al?.max ?? 0) as 0 | 1 | 2 | 3,
      ind.diesActivitat ?? -1,
      estatObjectius(ctx, id),
      o.radar?.get(id) ?? 0,
      res?.percentatge != null ? Math.round(res.percentatge * 10) : -1,
      0,
    ];
  });
}

/** La militància agregada es mostra a tothom amb accés a l'Atles (emmascarada). */
export function potVeureMilitancia(perm: PermisosAtlesEfectius): boolean {
  return perm.atles !== "NONE";
}

/** Files de la taula (vista llista, fitxa de comarca, exportacions). */
export function filesTaula(ctx: ContextAtles, ids: ReadonlyArray<string>, o: OpcionsVista): AtlesFilaTaula[] {
  const perAmbit = alertesPerAmbit(o.alertes);
  const llindar = ctx.ix.dades.parametres.llindarComptadors;
  const estatsCand = new Map(ctx.ix.dades.cataleg.estatsCandidatura.map((e) => [e.clau, e]));
  return ids.map((id) => {
    const a = ctx.ambits.get(id)!;
    const fora = !abastPotVeure(o.abast, id);
    const ind = indicadorsDe(ctx, id);
    const est = estatDe(ctx, id);
    const impl = ctx.ix.dades.implantacions.get(id);
    const cand = ctx.ix.candidaturaPerAmbit.get(id);
    const ec = cand ? estatsCand.get(cand.estatClau) : null;
    const al = perAmbit.get(id);
    const res = ctx.ix.dades.resultats.get(id);
    const candRef: AtlesEstatCandidaturaRef | null = ec ? { clau: ec.clau, nom: ec.nom, ordre: ec.ordre, color: ec.color, fase: ec.fase } : null;
    const cap = cand?.capDeLlistaId ? o.persones?.get(cand.capDeLlistaId) ?? { id: cand.capDeLlistaId, nom: "" } : null;
    const fila: AtlesFilaTaula = {
      ambitId: id,
      clau: clauGeo(id),
      tipus: a.tipus,
      nom: a.nom,
      comarcaCodi: a.comarcaCodi ?? null,
      comarcaNom: o.nomComarca?.(a.comarcaCodi) ?? null,
      vegueriaCodi: a.vegueriaCodi ?? null,
      demarcacioId: a.tipus === "MUNICIPI" ? a.parentId : null,
      poblacio: a.poblacio ?? null,
      estat: fora ? null : estatRef(est.estat),
      estatManual: !fora && est.manual,
      prioritat: fora ? null : impl?.prioritat ?? null,
      etiquetes: fora ? [] : impl?.etiquetes ?? [],
      capDeLlista: fora ? null : personaRef(cap, "CANDIDATURA", o.perm),
      capConfirmat: !fora && ind.capConfirmat,
      candidatura: fora ? null : candRef,
      titulars: fora ? 0 : ind.titulars,
      ple: ind.ple || midaLlista(ctx.ix.poblacio.get(a.id) ?? null).ple,
      pctLlista: fora ? 0 : ind.pctLlista,
      organ: fora || !ind.organPrincipal ? null : { id: ind.organPrincipal.id, salut: ind.organPrincipal.salut as 0 | 1 | 2 | 3 | 4, pctObligatoris: ind.organPrincipal.pctObligatoris, vacants: ind.organPrincipal.vacantsObligatoris },
      regidors: fora ? 0 : ind.regidors,
      govern: fora ? 0 : ind.alcaldia ? 2 : ind.govern ? 1 : 0,
      militantsJoves: fora ? null : comptador(ind.joves, llindar, o.perm),
      afiliats: fora ? null : comptador(ind.afiliats, llindar, o.perm),
      alertes: fora ? 0 : al?.n ?? 0,
      alertaMax: fora ? 0 : ((al?.max ?? 0) as 0 | 1 | 2 | 3),
      diesActivitat: fora ? null : ind.diesActivitat,
      radar: fora ? 0 : o.radar?.get(id) ?? 0,
      pctVot: fora ? null : res?.percentatge ?? null,
      fora,
    };
    return fila;
  });
}

// ─── Agregats ────────────────────────────────────────────────────────────────

interface GrupAgregat {
  codi: string;
  ambitId: string | null;
  nom: string;
  unitats: string[];
}

/** Grups d'unitats per nivell. Per a comarca/vegueria/demarcació s'usen MUNICIPIS; per a districte, BARRIS. */
export function grupsDe(ctx: ContextAtles, nivell: AtlesNivellAgregat, nomComarca?: (c: string) => string | null, nomVegueria?: (c: string) => string | null): GrupAgregat[] {
  const grups = new Map<string, GrupAgregat>();
  const afegeix = (codi: string, ambitId: string | null, nom: string, u: string) => {
    const g = grups.get(codi) ?? { codi, ambitId, nom, unitats: [] };
    g.unitats.push(u);
    grups.set(codi, g);
  };
  for (const a of ctx.ambits.values()) {
    if (a.actiu === false) continue;
    if (nivell === "districte") {
      if (a.tipus !== "BARRI" || !a.parentId) continue;
      const d = ctx.ambits.get(a.parentId);
      if (d) afegeix(d.codi, d.id, d.nom, a.id);
      continue;
    }
    if (a.tipus !== "MUNICIPI") continue;
    if (nivell === "comarca" && a.comarcaCodi) afegeix(a.comarcaCodi, `D${a.comarcaCodi === "13" ? "13" : a.comarcaCodi}`, nomComarca?.(a.comarcaCodi) ?? a.comarcaCodi, a.id);
    if (nivell === "vegueria" && a.vegueriaCodi) afegeix(a.vegueriaCodi, `V${a.vegueriaCodi}`, nomVegueria?.(a.vegueriaCodi) ?? ctx.ambits.get(`V${a.vegueriaCodi}`)?.nom ?? a.vegueriaCodi, a.id);
    if (nivell === "demarcacio" && a.parentId) {
      const dm = ctx.ambits.get(a.parentId);
      if (dm) afegeix(dm.codi, dm.id, dm.nom, a.id);
    }
  }
  // La comarca oficial 13 (Barcelonès) inclou Barcelona; el seu àmbit orgànic D13 no. No hi ha àmbit exacte.
  if (nivell === "comarca") for (const g of grups.values()) if (g.codi === "13") g.ambitId = null;
  return [...grups.values()].sort((a, b) => a.nom.localeCompare(b.nom, "ca"));
}

export function agregaUnitats(ctx: ContextAtles, g: GrupAgregat, nivell: AtlesNivellAgregat, o: OpcionsVista): AtlesAgregat {
  const llindar = ctx.ix.dades.parametres.llindarComptadors;
  const umbralCoberta = ctx.ix.estatPerClau.get(ctx.ix.dades.parametres.estatPoblacioCoberta)?.ordre ?? Infinity;
  const perAmbit = alertesPerAmbit(o.alertes);
  const unitats = g.unitats.filter((u) => abastPotVeure(o.abast, u));
  const perEstat: Record<string, number> = {};
  let ambPresencia = 0, ambCap = 0, completes = 0, agrupacions = 0, poblacio = 0, coberta = 0, regidors = 0, afiliats = 0, joves = 0, alertes = 0, critiques = 0, necessaris = 0, confirmats = 0, radar = 0;
  for (const u of unitats) {
    const a = ctx.ambits.get(u)!;
    const ind = indicadorsDe(ctx, u);
    const est = estatDe(ctx, u).estat;
    if (est) perEstat[est.clau] = (perEstat[est.clau] ?? 0) + 1;
    if (est?.presencia) ambPresencia++;
    if (ind.capDeLlista) ambCap++;
    if (ind.llistaCompleta) completes++;
    if (ind.organConstituit) agrupacions++;
    const pob = a.poblacio ?? 0;
    poblacio += pob;
    if (est && est.ordre >= umbralCoberta) coberta += pob;
    regidors += ind.regidors;
    afiliats += ind.afiliats;
    joves += ind.joves;
    const al = perAmbit.get(u);
    alertes += al?.n ?? 0;
    if (al?.max === 3) critiques++;
    if (a.tipus === "MUNICIPI") {
      necessaris += midaLlista(ctx.ix.poblacio.get(a.id) ?? null).titularsObjectiu;
      confirmats += Math.min(ind.titulars, ind.ple || Infinity);
    }
    radar += o.radar?.get(u) ?? 0;
  }
  const n = unitats.length;
  return {
    nivell,
    codi: g.codi,
    ambitId: g.ambitId,
    nom: g.nom,
    unitats: n,
    perEstat,
    ambPresencia,
    ambCapDeLlista: ambCap,
    pctAmbCap: n ? Math.round((ambCap / n) * 1000) / 10 : 0,
    llistesCompletes: completes,
    agrupacions,
    poblacio,
    poblacioCoberta: coberta,
    pctPoblacioCoberta: poblacio ? Math.round((coberta / poblacio) * 1000) / 10 : 0,
    regidors,
    afiliats: comptador(afiliats, llindar, o.perm),
    militantsJoves: comptador(joves, llindar, o.perm),
    alertes,
    alertesCritiques: critiques,
    titularsNecessaris: necessaris,
    titularsConfirmats: confirmats,
    radarMitja: n ? Math.round(radar / n) : 0,
  };
}

export function agregats(ctx: ContextAtles, nivell: AtlesNivellAgregat, o: OpcionsVista, noms?: { comarca?: (c: string) => string | null; vegueria?: (c: string) => string | null }): AtlesAgregat[] {
  return grupsDe(ctx, nivell, noms?.comarca, noms?.vegueria)
    .map((g) => agregaUnitats(ctx, g, nivell, o))
    .filter((a) => a.unitats > 0);
}

/** Agregat del subarbre d'un àmbit (fitxa de demarcació, vegueria, districte o Catalunya). */
export function agregatDeAmbit(ctx: ContextAtles, ambitId: string, o: OpcionsVista): AtlesAgregat | null {
  const a = ctx.ambits.get(ambitId);
  if (!a || a.tipus === "MUNICIPI" || a.tipus === "BARRI") return null;
  const tipusUnitat = a.tipus === "DISTRICTE" ? "BARRI" : "MUNICIPI";
  const unitats = ctx.arbre.descendents(ambitId).filter((id) => ctx.ambits.get(id)?.tipus === tipusUnitat);
  const nivell: AtlesNivellAgregat = a.tipus === "DISTRICTE" ? "districte" : a.tipus === "VEGUERIA" ? "vegueria" : "demarcacio";
  return agregaUnitats(ctx, { codi: a.codi, ambitId: a.id, nom: a.nom, unitats }, nivell, o);
}

// ─── KPI ─────────────────────────────────────────────────────────────────────

export function calculaKpi(ctx: ContextAtles, o: OpcionsVista, ambitId = "CAT"): AtlesKpi {
  const d = ctx.ix.dades;
  const llindar = d.parametres.llindarComptadors;
  const municipis = ctx.arbre.descendents(ambitId).filter((id) => ctx.ambits.get(id)?.tipus === "MUNICIPI" && abastPotVeure(o.abast, id));
  const umbral = ctx.ix.estatPerClau.get(d.parametres.estatPoblacioCoberta)?.ordre ?? Infinity;
  const perEstat: Record<string, number> = {};
  let ambPresencia = 0, poblacio = 0, coberta = 0, ambCap = 0, confirmats = 0, pobCap = 0, completes = 0, regidors = 0, alcaldies = 0, agrupacions = 0, afiliats = 0, joves = 0, necessaris = 0, candidats = 0;
  for (const id of municipis) {
    const a = ctx.ambits.get(id)!;
    const ind = indicadorsDe(ctx, id);
    const est = estatDe(ctx, id).estat;
    const pob = a.poblacio ?? 0;
    if (est) perEstat[est.clau] = (perEstat[est.clau] ?? 0) + 1;
    if (est?.presencia) ambPresencia++;
    poblacio += pob;
    if (est && est.ordre >= umbral) coberta += pob;
    if (ind.capDeLlista) {
      ambCap++;
      pobCap += pob;
    }
    if (ind.capConfirmat) confirmats++;
    if (ind.llistaCompleta) completes++;
    regidors += ind.regidors;
    if (ind.alcaldia) alcaldies++;
    if (ind.organConstituit) agrupacions++;
    afiliats += ind.afiliats;
    joves += ind.joves;
    if (ctx.ix.candidaturaPerAmbit.has(id)) {
      necessaris += midaLlista(ctx.ix.poblacio.get(a.id) ?? null).titularsObjectiu;
      candidats += Math.min(ind.titulars, ind.ple || Infinity);
    }
  }
  // Barris de Barcelona: també compten agrupacions i joves (no població ni municipis)
  let organsAmbVacants = 0;
  const visibles = new Set(ctx.arbre.descendents(ambitId));
  for (const org of d.organs) {
    if (org.estat === "DISSOLT" || !visibles.has(org.ambitId) || !abastPotVeure(o.abast, org.ambitId)) continue;
    const av = ctx.ix.avaluacions.get(org.id);
    if (av && (org.estat === "CONSTITUIT" || org.estat === "EN_RENOVACIO") && av.vacantsObligatoris.length) organsAmbVacants++;
  }
  const objectius = d.objectius.filter((x) => visibles.has(x.ambitId) && abastPotVeure(o.abast, x.ambitId)).map((x) => progresObjectiu(ctx, x));
  const alertes = { CRITICA: 0, AVIS: 0, INFO: 0 };
  for (const a of o.alertes) if (!a.ambitId || (visibles.has(a.ambitId) && abastPotVeure(o.abast, a.ambitId))) alertes[a.severitat]++;
  let eleccio: AtlesKpi["eleccio"] = null;
  if (d.eleccio) {
    const cal = calculaCalendari(d.eleccio, d.avui, ajustosCalendari(d.eleccio.calendari, d.parametres.diesConvocatoria));
    eleccio = { id: d.eleccio.id, nom: d.eleccio.nom, data: cal.eleccions, diesFins: diesEntre(d.avui, cal.eleccions), seguentFita: cal.seguent };
  }
  return {
    municipis: municipis.length,
    ambPresencia,
    perEstat,
    poblacio,
    poblacioCoberta: coberta,
    pctPoblacioCoberta: poblacio ? Math.round((coberta / poblacio) * 1000) / 10 : 0,
    ambCapDeLlista: ambCap,
    capsConfirmats: confirmats,
    pctPoblacioAmbCap: poblacio ? Math.round((pobCap / poblacio) * 1000) / 10 : 0,
    llistesCompletes: completes,
    candidatsConfirmats: candidats,
    candidatsNecessaris: necessaris,
    regidors,
    alcaldies,
    agrupacionsConstituides: agrupacions,
    organsAmbVacants,
    afiliats: comptador(afiliats, llindar, o.perm),
    militantsJoves: comptador(joves, llindar, o.perm),
    objectius: { total: objectius.length, assolits: objectius.filter((p) => p.assolit).length, vencuts: objectius.filter((p) => p.vencut).length },
    alertes,
    eleccio,
  };
}
