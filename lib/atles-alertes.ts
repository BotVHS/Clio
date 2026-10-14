/**
 * Atles — alertes calculades a partir de les dades i de les regles editables
 * (AtlesReglaAlerta: activa, severitat, paràmetres). Mòdul PUR.
 *
 * Regles implementades (clau → origen):
 *  ORGAN_CARRECS_OBLIGATORIS (estatuts 23.2) · COMITE_NOMBRE_MEMBRES (23.2) ·
 *  MANDAT_CADUCAT (23.1, 28, 30.1) · ORGAN_SENSE_REUNIO (24, 29) ·
 *  AFILIATS_SENSE_AGRUPACIO (22.1) · DEMARCACIO_SENSE_COMITE (26, 28) ·
 *  COMARCAL_SENSE_REPRESENTANT_LOCAL (28.4.a) · VEGUERIA_SENSE_PRESIDENT (30) ·
 *  AGRUPACIO_MUNICIPIS_MIDA (25.1) · CANDIDAT_MILITANCIA (99, 100) ·
 *  PRIMARIES_RECORDATORI (91) · MULTIPLES_CARRECS_ELECTES (107) · LIMIT_MANDATS (108) ·
 *  LLISTA_PENDENT_APROVACIO (92) · PRIORITARI_SENSE_CAP · LLISTA_INCOMPLETA ·
 *  LLISTA_PARITAT (LOREG 44 bis) · CANDIDAT_DOCUMENTACIO · CANDIDAT_DUPLICAT ·
 *  SENSE_ACTIVITAT · ESTAT_RETROCEDIT · REGIDOR_SITUACIO · QUALITAT_DADES ·
 *  REPRESENTANT_GENERAL (LOREG 168, 186) · OBJECTIU_VENCUT · ORGAN_DUPLICAT.
 *
 * Cada alerta té una clau estable "<REGLA>:<objecte>" per poder-la assignar, ajornar o
 * descartar (AtlesAlertaEstat) i per no notificar-la dues vegades.
 */

import { ajustosCalendari, calculaCalendari, dataFita, diesEntre } from "./atles-calendari";
import { validaLlista } from "./atles-candidatura";
import { falten, ordinal, pl } from "./atles-text";
import { reglaDeEleccio } from "./atles-estats";
import type { ReglaCataleg, Severitat } from "./atles-model";
import { progresObjectiu } from "./atles-objectius";
import { admetDiversosPerAmbit } from "./atles-organs";
import { estatDe, indicadorsDe, municipisDe, type ContextAtles } from "./atles-resum";

export type TipusObjecteAlerta = "AMBIT" | "ORGAN" | "CANDIDATURA" | "PERSONA" | "REGIDOR" | "OBJECTIU" | "ELECCIO" | "GLOBAL";

export interface Alerta {
  /** Clau estable "<REGLA>:<TIPUS>:<id>" */
  clau: string;
  regla: string;
  severitat: Severitat;
  ambitId: string | null;
  titol: string;
  detall: string | null;
  objecte: { tipus: TipusObjecteAlerta; id: string };
  /** Data límit relacionada (yyyy-mm-dd) */
  dataLimit: string | null;
  ref: string | null;
}

export const ORDRE_SEVERITAT: Record<Severitat, number> = { CRITICA: 3, AVIS: 2, INFO: 1 };

const DIA = 86400000;
const num = (p: Record<string, unknown>, k: string, d: number) => (typeof p[k] === "number" && Number.isFinite(p[k] as number) ? (p[k] as number) : d);
const llista = (p: Record<string, unknown>, k: string, d: string[]) => (Array.isArray(p[k]) ? (p[k] as unknown[]).map(String) : d);
const bool = (p: Record<string, unknown>, k: string, d: boolean) => (typeof p[k] === "boolean" ? (p[k] as boolean) : d);
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

/** Regles implementades al codi (el catàleg només pot activar/configurar aquestes). */
export const REGLES_IMPLEMENTADES = [
  "ORGAN_CARRECS_OBLIGATORIS", "COMITE_NOMBRE_MEMBRES", "MANDAT_CADUCAT", "ORGAN_SENSE_REUNIO",
  "AFILIATS_SENSE_AGRUPACIO", "DEMARCACIO_SENSE_COMITE", "COMARCAL_SENSE_REPRESENTANT_LOCAL",
  "VEGUERIA_SENSE_PRESIDENT", "AGRUPACIO_MUNICIPIS_MIDA", "CANDIDAT_MILITANCIA", "PRIMARIES_RECORDATORI",
  "MULTIPLES_CARRECS_ELECTES", "LIMIT_MANDATS", "LLISTA_PENDENT_APROVACIO", "PRIORITARI_SENSE_CAP",
  "LLISTA_INCOMPLETA", "LLISTA_PARITAT", "CANDIDAT_DOCUMENTACIO", "CANDIDAT_DUPLICAT", "SENSE_ACTIVITAT",
  "ESTAT_RETROCEDIT", "REGIDOR_SITUACIO", "QUALITAT_DADES", "REPRESENTANT_GENERAL", "OBJECTIU_VENCUT",
  "ORGAN_DUPLICAT",
] as const;

export function calculaAlertes(ctx: ContextAtles): Alerta[] {
  const d = ctx.ix.dades;
  const ix = ctx.ix;
  const avui = d.avui;
  const regles = new Map(d.cataleg.regles.filter((r) => r.activa).map((r) => [r.clau, r]));
  const out: Alerta[] = [];
  const nomAmbit = (id: string | null) => (id ? ctx.ambits.get(id)?.nom ?? id : "");
  const afegeix = (r: ReglaCataleg, a: Omit<Alerta, "clau" | "regla" | "severitat" | "ref"> & { severitat?: Severitat }) => {
    out.push({
      clau: `${r.clau}:${a.objecte.tipus}:${a.objecte.id}`,
      regla: r.clau,
      severitat: a.severitat ?? r.severitat,
      ambitId: a.ambitId,
      titol: a.titol,
      detall: a.detall,
      objecte: a.objecte,
      dataLimit: a.dataLimit,
      ref: r.refEstatuts ?? null,
    });
  };
  const regla = (clau: string) => regles.get(clau) ?? null;

  // Calendari de l'elecció activa
  const cal = d.eleccio ? calculaCalendari(d.eleccio, avui, ajustosCalendari(d.eleccio.calendari, d.parametres.diesConvocatoria)) : null;
  const presentacio = cal ? dataFita(cal, "PRESENTACIO_CANDIDATURES") : null;
  const diesPresentacio = presentacio ? diesEntre(avui, presentacio) : null;

  // ── Òrgans ────────────────────────────────────────────────────────────────
  const rDupOrg = regla("ORGAN_DUPLICAT");
  if (rDupOrg) {
    // Un sol òrgan vigent de cada tipus per àmbit (excepte els sectorials). Les dades
    // anteriors a la validació de l'API poden tenir duplicats: s'avisa sobre el més recent.
    const grups = new Map<string, typeof d.organs>();
    for (const o of d.organs) {
      if (o.estat === "DISSOLT" || admetDiversosPerAmbit(ix.tipusOrgan.get(o.tipusId)?.nivell ?? "")) continue;
      const k = `${o.tipusId}|${o.ambitId}`;
      grups.set(k, [...(grups.get(k) ?? []), o]);
    }
    for (const g of grups.values()) {
      if (g.length < 2) continue;
      const ordenats = [...g].sort((x, y) => (x.dataConstitucio?.getTime() ?? 0) - (y.dataConstitucio?.getTime() ?? 0) || x.id.localeCompare(y.id));
      const darrer = ordenats[ordenats.length - 1];
      const t = ix.tipusOrgan.get(darrer.tipusId);
      afegeix(rDupOrg, {
        ambitId: darrer.ambitId,
        titol: `${nomAmbit(darrer.ambitId)}: ${g.length} òrgans vigents del tipus «${t?.nom ?? "òrgan"}»`,
        detall: `${ordenats.map((o) => o.nom).join(", ")}. Dissol els que sobrin: només n'hi pot haver un per àmbit.`,
        objecte: { tipus: "ORGAN", id: darrer.id },
        dataLimit: null,
      });
    }
  }
  for (const o of d.organs) {
    if (o.estat === "DISSOLT") continue;
    const av = ix.avaluacions.get(o.id);
    const t = ix.tipusOrgan.get(o.tipusId);
    if (!av) continue;
    const vigent = o.estat === "CONSTITUIT" || o.estat === "EN_RENOVACIO";
    let r = regla("ORGAN_CARRECS_OBLIGATORIS");
    if (r && vigent && av.vacantsObligatoris.length) {
      afegeix(r, { ambitId: o.ambitId, titol: `${o.nom}: sense ${av.vacantsObligatoris.join(" ni ")}`, detall: `Càrrecs obligatoris vacants del quadre mínim (${t?.nom ?? "òrgan"})`, objecte: { tipus: "ORGAN", id: o.id }, dataLimit: null });
    }
    r = regla("COMITE_NOMBRE_MEMBRES");
    if (r && vigent && !av.nombreOk) {
      afegeix(r, { ambitId: o.ambitId, titol: `${o.nom}: ${av.motiuNombre}`, detall: null, objecte: { tipus: "ORGAN", id: o.id }, dataLimit: null });
    }
    r = regla("MANDAT_CADUCAT");
    if (r && vigent && av.diesFiMandat !== null) {
      const diesAvis = num(r.parametres, "diesAvis", 90);
      if (av.mandatCaducat) {
        afegeix(r, { severitat: "CRITICA", ambitId: o.ambitId, titol: `${o.nom}: mandat caducat fa ${pl(-av.diesFiMandat, "dia", "dies")}`, detall: "Cal renovar l'òrgan", objecte: { tipus: "ORGAN", id: o.id }, dataLimit: iso(av.fiMandat) });
      } else if (av.diesFiMandat <= diesAvis) {
        afegeix(r, { ambitId: o.ambitId, titol: `${o.nom}: el mandat acaba d'aquí a ${pl(av.diesFiMandat, "dia", "dies")}`, detall: null, objecte: { tipus: "ORGAN", id: o.id }, dataLimit: iso(av.fiMandat) });
      }
    }
    r = regla("ORGAN_SENSE_REUNIO");
    if (r && av.reunioVencuda) {
      afegeix(r, { ambitId: o.ambitId, titol: av.diesSenseReunio === null ? `${o.nom}: cap reunió registrada` : `${o.nom}: sense reunió fa ${pl(av.diesSenseReunio, "dia", "dies")}`, detall: t?.reunioCadaDies ? `Periodicitat mínima: ${pl(t.reunioCadaDies, "dia", "dies")}` : null, objecte: { tipus: "ORGAN", id: o.id }, dataLimit: null });
    }
    r = regla("AGRUPACIO_MUNICIPIS_MIDA");
    if (r && t?.nivell === "LOCAL") {
      const coberts = Array.from(new Set([o.ambitId, ...o.ambitsCoberts])).filter((a) => ctx.ambits.get(a)?.tipus === "MUNICIPI");
      if (coberts.length > 1) {
        const llindar = num(r.parametres, "llindar", 1000);
        const grans = coberts.filter((a) => (ctx.ambits.get(a)?.poblacio ?? 0) > llindar);
        const comarques = new Set(coberts.map((a) => ctx.ambits.get(a)?.comarcaCodi));
        if (grans.length > 1 || comarques.size > 1) {
          afegeix(r, { ambitId: o.ambitId, titol: `${o.nom}: agrupació de municipis fora de norma`, detall: [grans.length > 1 ? `${grans.length} municipis de més de ${llindar} hab.` : null, comarques.size > 1 ? "municipis de comarques diferents" : null].filter(Boolean).join("; "), objecte: { tipus: "ORGAN", id: o.id }, dataLimit: null });
        }
      }
    }
  }

  // ── Unitats d'implantació ─────────────────────────────────────────────────
  const rAfil = regla("AFILIATS_SENSE_AGRUPACIO");
  const rAct = regla("SENSE_ACTIVITAT");
  const rRet = regla("ESTAT_RETROCEDIT");
  const rPrio = regla("PRIORITARI_SENSE_CAP");
  for (const u of ctx.unitats) {
    const a = ctx.ambits.get(u);
    if (!a) continue;
    const ind = indicadorsDe(ctx, u);
    const est = estatDe(ctx, u);
    if (rAfil && (a.tipus === "MUNICIPI" || a.tipus === "BARRI")) {
      const min = num(rAfil.parametres, "minAfiliats", 5);
      const teAgrupacio = (ix.organsPerAmbit.get(u) ?? []).some((o) => ix.tipusOrgan.get(o.tipusId)?.nivell === "LOCAL");
      if (ind.afiliats >= min && !teAgrupacio && !(a.id === "M08019")) {
        afegeix(rAfil, { ambitId: u, titol: `${a.nom}: ${pl(ind.afiliats, "afiliat", "afiliats")} i cap agrupació local`, detall: `Es pot constituir l'agrupació local (mínim ${pl(min, "afiliat", "afiliats")})`, objecte: { tipus: "AMBIT", id: u }, dataLimit: null });
      }
    }
    if (rAct && est.estat && est.estat.ordre >= num(rAct.parametres, "ordreMin", 2)) {
      const dies = num(rAct.parametres, "dies", 90);
      const diesAvis = num(rAct.parametres, "diesAvis", 180);
      if (ind.diesActivitat === null || ind.diesActivitat > dies) {
        afegeix(rAct, {
          severitat: ind.diesActivitat === null || ind.diesActivitat > diesAvis ? "AVIS" : rAct.severitat,
          ambitId: u,
          titol: ind.diesActivitat === null ? `${a.nom}: cap activitat registrada` : `${a.nom}: sense activitat des de fa ${pl(ind.diesActivitat, "dia", "dies")}`,
          detall: null,
          objecte: { tipus: "AMBIT", id: u },
          dataLimit: null,
        });
      }
    }
    if (rRet) {
      const ant = d.estatAnterior.get(u);
      const eAnt = ant ? ix.estatPerClau.get(ant) : null;
      if (eAnt && est.estat && est.estat.ordre < eAnt.ordre) {
        afegeix(rRet, { ambitId: u, titol: `${a.nom}: ha baixat de «${eAnt.nom}» a «${est.estat.nom}»`, detall: `Respecte de fa ${pl(num(rRet.parametres, "dies", 90), "dia", "dies")}`, objecte: { tipus: "AMBIT", id: u }, dataLimit: null });
      }
    }
    if (rPrio && d.eleccio) {
      const prio = d.implantacions.get(u)?.prioritat;
      if (prio && llista(rPrio.parametres, "prioritats", ["ALTA"]).includes(prio) && !ind.capDeLlista) {
        afegeix(rPrio, { ambitId: u, titol: `${a.nom}: municipi prioritari sense cap de llista`, detall: diesPresentacio !== null ? `${falten(diesPresentacio, "dia", "dies")} per a la presentació de candidatures` : null, objecte: { tipus: "AMBIT", id: u }, dataLimit: presentacio });
      }
    }
  }

  // ── Demarcacions i vegueries ─────────────────────────────────────────────
  const rDem = regla("DEMARCACIO_SENSE_COMITE");
  const rRep = regla("COMARCAL_SENSE_REPRESENTANT_LOCAL");
  const rVeg = regla("VEGUERIA_SENSE_PRESIDENT");
  const president = ix.tipusCarrecPerClau.get("PRESIDENT");
  const representant = ix.tipusCarrecPerClau.get("REPRESENTANT_COMARCAL");
  const ocupats = (o: { carrecs: Array<{ personaId: string | null; estat: string; dataFi: Date | null; tipusCarrecId: string }> }, tipusId?: string) =>
    o.carrecs.filter((c) => !c.dataFi && c.personaId && c.estat !== "VACANT" && c.estat !== "PROPOSAT" && (!tipusId || c.tipusCarrecId === tipusId));
  for (const a of ctx.ambits.values()) {
    if (a.actiu === false) continue;
    if (a.tipus === "DEMARCACIO" && (rDem || rRep)) {
      const comarcals = (ix.organsPerAmbit.get(a.id) ?? []).filter((o) => ix.tipusOrgan.get(o.tipusId)?.nivell === "COMARCA" && ix.tipusOrgan.get(o.tipusId)?.constitueixAgrupacio);
      const constituit = comarcals.find((o) => o.estat === "CONSTITUIT" || o.estat === "EN_RENOVACIO");
      if (rDem) {
        const nomesPres = bool(rDem.parametres, "nomesAmbPresencia", true);
        const ambPresencia = municipisDe(ctx, a.id).some((m) => estatDe(ctx, m).estat?.presencia);
        if (!nomesPres || ambPresencia) {
          if (!constituit) afegeix(rDem, { ambitId: a.id, titol: `${a.nom}: sense comitè executiu comarcal`, detall: null, objecte: { tipus: "AMBIT", id: a.id }, dataLimit: null });
          else if (president && ocupats(constituit, president.id).length === 0) afegeix(rDem, { ambitId: a.id, titol: `${a.nom}: comitè comarcal sense presidència`, detall: null, objecte: { tipus: "AMBIT", id: a.id }, dataLimit: null });
        }
      }
      if (rRep && constituit) {
        const personesComarcal = new Set(ocupats(constituit).map((c) => c.personaId as string));
        const fills = ctx.arbre.descendents(a.id).filter((id) => id !== a.id);
        const locals = new Set<string>();
        for (const f of fills) for (const o of ix.organsPerAmbit.get(f) ?? []) {
          const t = ix.tipusOrgan.get(o.tipusId);
          if (t?.nivell === "LOCAL" && t.constitueixAgrupacio && o.estat === "CONSTITUIT") locals.add(o.id);
        }
        for (const oid of locals) {
          const o = d.organs.find((x) => x.id === oid)!;
          const reps = ocupats(o).filter((c) => c.tipusCarrecId === president?.id || c.tipusCarrecId === representant?.id).map((c) => c.personaId as string);
          if (!reps.some((p) => personesComarcal.has(p))) {
            afegeix(rRep, { ambitId: a.id, titol: `${a.nom}: ${o.nom} no té representant al comitè comarcal`, detall: "El president/a del comitè local o el representant elegit n'ha de formar part (art. 28.4.a)", objecte: { tipus: "ORGAN", id: o.id }, dataLimit: null });
          }
        }
      }
    }
    if (a.tipus === "VEGUERIA" && rVeg) {
      const pres = ix.tipusCarrecPerClau.get("PRESIDENT_VEGUERIA");
      const organs = (ix.organsPerAmbit.get(a.id) ?? []).filter((o) => ix.tipusOrgan.get(o.tipusId)?.nivell === "VEGUERIA");
      const te = organs.some((o) => ocupats(o, pres?.id).length > 0);
      if (!te) afegeix(rVeg, { ambitId: a.id, titol: `${a.nom}: sense president/a de vegueria`, detall: null, objecte: { tipus: "AMBIT", id: a.id }, dataLimit: null });
    }
  }

  // ── Candidatures ─────────────────────────────────────────────────────────
  const rMil = regla("CANDIDAT_MILITANCIA");
  const rPrim = regla("PRIMARIES_RECORDATORI");
  const rPend = regla("LLISTA_PENDENT_APROVACIO");
  const rInc = regla("LLISTA_INCOMPLETA");
  const rPar = regla("LLISTA_PARITAT");
  const rDoc = regla("CANDIDAT_DOCUMENTACIO");
  const rDup = regla("CANDIDAT_DUPLICAT");
  const estatsCand = new Map(d.cataleg.estatsCandidatura.map((e) => [e.clau, e]));
  const aparicions = new Map<string, string[]>();
  for (const c of d.candidatures) {
    const a = ctx.ambits.get(c.ambitId);
    const nom = a?.nom ?? c.ambitId;
    const fase = estatsCand.get(c.estatClau)?.fase ?? "PREPARACIO";
    const enJoc = fase !== "PREVIA" && fase !== "DESCARTADA";
    const vius = c.candidats.filter((x) => x.estat !== "RENUNCIA");
    if (!enJoc) continue;
    for (const x of vius) aparicions.set(x.personaId, [...(aparicions.get(x.personaId) ?? []), c.id]);
    const v = validaLlista(c.candidats, ix.poblacio.get(c.ambitId) ?? null, { regla: reglaDeEleccio(d), taulaSuplents: d.parametres.suplentsRecomanats });
    if (rMil) {
      const mesos = num(rMil.parametres, "mesosMin", 6);
      for (const x of vius) {
        if (x.excepcioMilitancia) continue;
        const p = d.personesInfo.get(x.personaId);
        if (!p) continue;
        let motiu: string | null = null;
        if (!p.afiliat) motiu = "candidat/a independent: cal l'acord de la junta i el vist-i-plau del Comitè de Govern (art. 100)";
        else if (!p.dataAfiliacio || (avui.getTime() - p.dataAfiliacio.getTime()) / DIA < mesos * 30.44) motiu = `menys de ${pl(mesos, "mes", "mesos")} de militància (art. 99.1.a)`;
        else if (p.quotaAlDia === false) motiu = "quota anual pendent (art. 99.1.b)";
        if (motiu) afegeix(rMil, { ambitId: c.ambitId, titol: `${nom}: candidat/a núm. ${x.ordre}${x.suplent ? " (suplent)" : ""} — ${motiu}`, detall: "Requereix excepció raonada del Comitè de Govern", objecte: { tipus: "PERSONA", id: `${c.id}:${x.personaId}` }, dataLimit: null });
      }
    }
    if (rPrim && c.primaries === null && (a?.poblacio ?? 0) > num(rPrim.parametres, "llindar", 30000)) {
      afegeix(rPrim, { ambitId: c.ambitId, titol: `${nom}: decidir si el cap de llista es tria per primàries`, detall: "Municipi de més de 30.000 habitants (art. 91)", objecte: { tipus: "CANDIDATURA", id: c.id }, dataLimit: null });
    }
    if (rPend && llista(rPend.parametres, "estats", ["PROPOSADA_JUNTA_LOCAL"]).includes(c.estatClau)) {
      afegeix(rPend, { ambitId: c.ambitId, titol: `${nom}: llista pendent d'aprovació pel Comitè de Govern`, detall: null, objecte: { tipus: "CANDIDATURA", id: c.id }, dataLimit: presentacio });
    }
    if (rInc && fase !== "FINAL" && fase !== "PRESENTADA" && !v.completa && diesPresentacio !== null) {
      const diesAvis = num(rInc.parametres, "diesAvis", 120);
      const diesCritic = num(rInc.parametres, "diesCritic", 30);
      if (diesPresentacio <= diesAvis) {
        afegeix(rInc, { severitat: diesPresentacio <= diesCritic ? "CRITICA" : rInc.severitat, ambitId: c.ambitId, titol: `${nom}: llista incompleta (${v.titulars}/${v.mida.ple} titulars)`, detall: `${falten(diesPresentacio, "dia", "dies")} per a la presentació`, objecte: { tipus: "CANDIDATURA", id: c.id }, dataLimit: presentacio });
      }
    }
    if (rPar && vius.length >= 2 && !v.paritat.ok) {
      afegeix(rPar, { ambitId: c.ambitId, titol: `${nom}: la llista no compleix la paritat`, detall: v.paritat.errors.join("; "), objecte: { tipus: "CANDIDATURA", id: c.id }, dataLimit: presentacio });
    }
    if (rDoc && (v.senseAcceptacio || v.senseElegibilitat) && diesPresentacio !== null && diesPresentacio <= num(rDoc.parametres, "diesAvis", 45)) {
      afegeix(rDoc, { ambitId: c.ambitId, titol: `${nom}: documentació de candidats pendent`, detall: [v.senseAcceptacio ? `${v.senseAcceptacio} sense acceptació signada` : null, v.senseElegibilitat ? `${v.senseElegibilitat} sense elegibilitat verificada` : null].filter(Boolean).join(" · "), objecte: { tipus: "CANDIDATURA", id: c.id }, dataLimit: presentacio });
    }
  }
  if (rDup) {
    for (const [persona, cands] of aparicions) {
      if (cands.length > 1) {
        const noms = Array.from(new Set(cands)).map((cid) => nomAmbit(d.candidatures.find((c) => c.id === cid)?.ambitId ?? null));
        afegeix(rDup, { ambitId: d.candidatures.find((c) => c.id === cands[0])?.ambitId ?? null, titol: `Una persona figura en ${cands.length} posicions o candidatures`, detall: noms.join(", "), objecte: { tipus: "PERSONA", id: persona }, dataLimit: presentacio });
      }
    }
  }

  // ── Càrrecs electes ──────────────────────────────────────────────────────
  const rMult = regla("MULTIPLES_CARRECS_ELECTES");
  const rLim = regla("LIMIT_MANDATS");
  const rReg = regla("REGIDOR_SITUACIO");
  const vigents = d.regidors.filter((r) => r.estat !== "BAIXA" && !r.dataBaixa);
  if (rMult) {
    const exclosos = new Set(llista(rMult.parametres, "exclosos", ["CONSELLER_COMARCAL", "DIPUTAT_PROVINCIAL", "TINENT_ALCALDE", "PORTAVEU_GRUP"]));
    const perPersona = new Map<string, Set<string>>();
    for (const r of vigents) {
      if (!r.personaId || (r.tipusCarrecClau && exclosos.has(r.tipusCarrecClau))) continue;
      const s = perPersona.get(r.personaId) ?? new Set<string>();
      s.add(`${r.ambitId}:${r.tipusCarrecClau === "ALCALDE" || r.tipusCarrecClau === "REGIDOR" || !r.tipusCarrecClau ? "MUNICIPAL" : r.tipusCarrecClau}`);
      perPersona.set(r.personaId, s);
    }
    const maxim = num(rMult.parametres, "maxim", 2);
    for (const [p, s] of perPersona) {
      if (s.size > maxim) afegeix(rMult, { ambitId: null, titol: `Persona amb ${s.size} càrrecs electes o públics simultanis`, detall: `Màxim ${maxim} (art. 107)`, objecte: { tipus: "PERSONA", id: p }, dataLimit: null });
    }
  }
  for (const r of vigents) {
    const nom = `${r.nom} (${nomAmbit(r.ambitId)})`;
    if (rLim && r.mandatNum) {
      const max = num(rLim.parametres, "mandatMax", 3);
      if (r.mandatNum > max) afegeix(rLim, { severitat: "AVIS", ambitId: r.ambitId, titol: `${nom}: ${ordinal(r.mandatNum)} mandat consecutiu`, detall: "Cal el suport del Comitè de Govern en votació separada (art. 108.2)", objecte: { tipus: "REGIDOR", id: r.id }, dataLimit: null });
      else if (r.mandatNum === max) afegeix(rLim, { ambitId: r.ambitId, titol: `${nom}: darrer mandat permès (${ordinal(max)})`, detall: "Art. 108.1", objecte: { tipus: "REGIDOR", id: r.id }, dataLimit: null });
    }
    if (rReg && (r.estat === "NO_ADSCRIT" || r.estat === "EXPULSAT")) {
      afegeix(rReg, { ambitId: r.ambitId, titol: `${nom}: ${r.estat === "EXPULSAT" ? "expulsat/ada" : "no adscrit/a"} sense baixa tramitada`, detall: null, objecte: { tipus: "REGIDOR", id: r.id }, dataLimit: null });
    }
  }

  // ── Elecció, objectius i qualitat ────────────────────────────────────────
  const rRG = regla("REPRESENTANT_GENERAL");
  if (rRG && d.eleccio && cal && d.representantsGenerals === 0) {
    const limit = dataFita(cal, "REPRESENTANTS_GENERALS");
    if (limit) {
      const dies = diesEntre(avui, limit);
      const finestra = diesEntre(cal.convocatoria, limit) + 30;
      if (dies <= finestra) {
        afegeix(rRG, { ambitId: "CAT", titol: dies < 0 ? "Representants generals no designats (termini vençut)" : `Representants generals pendents de designar (${pl(dies, "dia", "dies")})`, detall: `Abans del ${ordinal(num(rRG.parametres, "diaLimit", 9))} dia posterior a la convocatòria`, objecte: { tipus: "ELECCIO", id: d.eleccio.id }, dataLimit: limit });
      }
    }
  }
  const rObj = regla("OBJECTIU_VENCUT");
  if (rObj) {
    for (const o of d.objectius) {
      const p = progresObjectiu(ctx, o);
      if (p.vencut) afegeix(rObj, { ambitId: o.ambitId, titol: `${nomAmbit(o.ambitId)}: objectiu vençut (${p.actual}/${p.objectiu})`, detall: null, objecte: { tipus: "OBJECTIU", id: o.id }, dataLimit: iso(o.dataLimit) });
    }
  }
  const rQ = regla("QUALITAT_DADES");
  if (rQ) {
    if (d.qualitat.personesSenseAmbit > 0) afegeix(rQ, { ambitId: null, titol: `${pl(d.qualitat.personesSenseAmbit, "persona", "persones")} sense àmbit assignat`, detall: null, objecte: { tipus: "GLOBAL", id: "PERSONES_SENSE_AMBIT" }, dataLimit: null });
    if (d.qualitat.jovesSenseIne > 0) afegeix(rQ, { ambitId: null, titol: `${pl(d.qualitat.jovesSenseIne, "militant jove", "militants joves")} sense municipi resolt`, detall: "Concilia'ls a l'Atles → Configuració", objecte: { tipus: "GLOBAL", id: "JOVES_SENSE_INE" }, dataLimit: null });
  }

  return out.sort((a, b) => ORDRE_SEVERITAT[b.severitat] - ORDRE_SEVERITAT[a.severitat] || a.titol.localeCompare(b.titol, "ca"));
}

/** Estat de gestió d'una alerta (AtlesAlertaEstat). */
export interface GestioAlerta {
  clau: string;
  estat: "OBERTA" | "ASSIGNADA" | "AJORNADA" | "DESCARTADA";
  assignadaA: string | null;
  ajornadaFins: Date | null;
  motiu: string | null;
}

/** Aplica la gestió: amaga les descartades i les ajornades vigents; marca l'assignació. */
export function aplicaGestio<A extends Alerta>(alertes: ReadonlyArray<A>, gestio: ReadonlyArray<GestioAlerta>, avui: Date, opts: { incloureOcultes?: boolean } = {}): Array<A & { gestio: GestioAlerta | null; oculta: boolean }> {
  const g = new Map(gestio.map((x) => [x.clau, x]));
  return alertes
    .map((a) => {
      const x = g.get(a.clau) ?? null;
      const oculta = !!x && (x.estat === "DESCARTADA" || (x.estat === "AJORNADA" && !!x.ajornadaFins && x.ajornadaFins > avui));
      return { ...a, gestio: x, oculta };
    })
    .filter((a) => opts.incloureOcultes || !a.oculta);
}

/** Resum per àmbit: nombre d'alertes i severitat màxima. */
export function alertesPerAmbit(alertes: ReadonlyArray<Alerta>): Map<string, { n: number; max: number }> {
  const m = new Map<string, { n: number; max: number }>();
  for (const a of alertes) {
    if (!a.ambitId) continue;
    const x = m.get(a.ambitId) ?? { n: 0, max: 0 };
    x.n++;
    x.max = Math.max(x.max, ORDRE_SEVERITAT[a.severitat]);
    m.set(a.ambitId, x);
  }
  return m;
}
