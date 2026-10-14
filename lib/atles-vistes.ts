/**
 * Atles — conversió de files de la BD i resultats de càlcul als tipus del contracte
 * (lib/atles-contracte.ts), aplicant la minimització de dades personals. Servidor.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { avaluaOrgan } from "./atles-organs";
import { validaLlista } from "./atles-candidatura";
import { reglaDeEleccio } from "./atles-estats";
import { progresObjectiu } from "./atles-objectius";
import { comptador, personaRef, potVeure, type PermisosAtlesEfectius } from "./atles-privacitat";
import { estatRef } from "./atles-agregats";
import { estatDe, indicadorsDe } from "./atles-resum";
import { ambitRef, dia, iso } from "./atles-api";
import type { Alerta } from "./atles-alertes";
import type { ContextAtles } from "./atles-resum";
import type {
  AtlesActivitat,
  AtlesAlerta,
  AtlesCandidaturaResum,
  AtlesCarrec,
  AtlesGestioAlerta,
  AtlesImplantacio,
  AtlesObjectiu,
  AtlesOrganResum,
  AtlesRegidor,
  AtlesValidacioLlista,
} from "./atles-contracte";
import type { ValidacioLlista } from "./atles-candidatura";
import type { AmbitNode } from "./atles-ambits";

export const includeCarrec = {
  tipusCarrec: { select: { id: true, clau: true, nom: true, categoria: true, public: true } },
  persona: { select: { id: true, nom: true, cognoms: true, sexe: true, anonimitzada: true, visibilitat: true } },
} satisfies Prisma.AtlesCarrecInclude;

export type CarrecAmbRel = Prisma.AtlesCarrecGetPayload<{ include: typeof includeCarrec }>;

export function vistaCarrec(c: CarrecAmbRel, perm: PermisosAtlesEfectius): AtlesCarrec {
  const context = c.tipusCarrec.public ? "PUBLIC" : c.organId ? "ORGAN" : "ORGAN";
  return {
    id: c.id,
    tipus: { id: c.tipusCarrec.id, clau: c.tipusCarrec.clau, nom: c.tipusCarrec.nom, categoria: c.tipusCarrec.categoria },
    organId: c.organId,
    ambitId: c.ambitId,
    persona: personaRef(c.persona, context, perm),
    estat: c.estat,
    origen: c.origen,
    dataInici: dia(c.dataInici),
    dataFi: dia(c.dataFi),
    motiuFi: c.motiuFi,
    vacantDes: dia(c.vacantDes),
    mandatNum: c.mandatNum,
    ordre: c.ordre,
    notes: potVeure(perm.organs) ? c.notes : null,
  };
}

/** Resum d'un òrgan a partir de les dades carregades (avaluació inclosa). */
export function vistaOrganResum(ctx: ContextAtles, organId: string, revisio = 1): AtlesOrganResum | null {
  const o = ctx.ix.dades.organs.find((x) => x.id === organId);
  if (!o) return null;
  const t = ctx.ix.tipusOrgan.get(o.tipusId);
  const av = ctx.ix.avaluacions.get(o.id) ?? avaluaOrgan(o, t ?? null, ctx.ix.dades.cataleg.quadre.filter((q) => q.tipusOrganId === o.tipusId), ctx.ix.tipusCarrec, ctx.ix.dades.avui);
  const a = ctx.ambits.get(o.ambitId);
  return {
    id: o.id,
    tipus: { id: o.tipusId, clau: t?.clau ?? "", nom: t?.nom ?? "", nivell: t?.nivell ?? "LOCAL" },
    ambit: a ? ambitRef(a) : { id: o.ambitId, tipus: "ALTRE", codi: o.ambitId, nom: o.ambitId },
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
    revisio,
  };
}

export function vistaValidacio(v: ValidacioLlista): AtlesValidacioLlista {
  return {
    ple: v.mida.ple,
    majoria: v.mida.majoria,
    llistesObertes: v.mida.llistesObertes,
    titularsMinimLegal: v.mida.titularsMinimLegal,
    titularsObjectiu: v.mida.titularsObjectiu,
    suplentsMax: v.mida.suplentsMax,
    suplentsRecomanats: v.mida.suplentsRecomanats,
    titulars: v.titulars,
    suplents: v.suplents,
    buitsTitulars: v.buitsTitulars,
    ordresDuplicats: v.ordresDuplicats,
    personesDuplicades: v.personesDuplicades,
    paritat: v.paritat,
    valida: v.valida,
    completa: v.completa,
    pctCompletesa: v.pctCompletesa,
    senseAcceptacio: v.senseAcceptacio,
    senseElegibilitat: v.senseElegibilitat,
    suplentsPendents: v.suplentsPendents,
    errors: v.errors,
    avisos: v.avisos,
  };
}

export const includeCandidatura = {
  eleccio: { select: { id: true, tipus: true, nom: true, data: true, reglaParitat: true } },
  ambit: { select: { id: true, tipus: true, codi: true, nom: true, poblacio: true } },
  estat: { select: { clau: true, nom: true, ordre: true, color: true, fase: true, transicions: true, terminiDies: true } },
  capDeLlista: { select: { id: true, nom: true, cognoms: true, sexe: true, anonimitzada: true, visibilitat: true } },
  candidats: { include: { persona: { select: { id: true, nom: true, cognoms: true, sexe: true, anonimitzada: true, visibilitat: true } } }, orderBy: [{ suplent: "asc" }, { ordre: "asc" }] },
} satisfies Prisma.AtlesCandidaturaInclude;

export type CandidaturaAmbRel = Prisma.AtlesCandidaturaGetPayload<{ include: typeof includeCandidatura }>;

export function validacioDe(c: CandidaturaAmbRel, ctx: ContextAtles): ValidacioLlista {
  const d = ctx.ix.dades;
  const regla = reglaDeEleccio({ eleccio: { ...(d.eleccio ?? { id: "", tipus: "MUNICIPALS", nom: "", data: new Date(), dataConvocatoria: null, calendari: null }), reglaParitat: c.eleccio.reglaParitat }, parametres: d.parametres });
  return validaLlista(
    c.candidats.map((x) => ({ ordre: x.ordre, suplent: x.suplent, sexe: x.persona.sexe, estat: x.estat, personaId: x.personaId, acceptacioSignada: x.acceptacioSignada, elegibilitatVerificada: x.elegibilitatVerificada })),
    ctx.ix.poblacio.has(c.ambitId) ? ctx.ix.poblacio.get(c.ambitId) : c.ambit.poblacio,
    { regla, taulaSuplents: d.parametres.suplentsRecomanats }
  );
}

export function vistaCandidaturaResum(c: CandidaturaAmbRel, ctx: ContextAtles, perm: PermisosAtlesEfectius, alertes: ReadonlyArray<Alerta>): AtlesCandidaturaResum {
  const v = validacioDe(c, ctx);
  return {
    id: c.id,
    eleccio: { id: c.eleccio.id, tipus: c.eleccio.tipus, nom: c.eleccio.nom, data: c.eleccio.data.toISOString().slice(0, 10) },
    ambit: ambitRef(c.ambit),
    estat: { clau: c.estat.clau, nom: c.estat.nom, ordre: c.estat.ordre, color: c.estat.color, fase: c.estat.fase },
    capDeLlista: personaRef(c.capDeLlista, "CANDIDATURA", perm),
    capConfirmat: c.capConfirmat,
    dataDesignacio: dia(c.dataDesignacio),
    marca: c.marca,
    primaries: c.primaries,
    poblacio: c.ambit.poblacio,
    titulars: v.titulars,
    suplents: v.suplents,
    ple: v.mida.ple,
    pctCompletesa: v.pctCompletesa,
    completa: v.completa,
    paritatOk: v.paritat.ok,
    alertes: alertes.filter((a) => a.objecte.id === c.id || (a.objecte.tipus === "PERSONA" && a.objecte.id.startsWith(`${c.id}:`))).length,
    revisio: c.revisio,
  };
}

export const includeRegidor = {
  ambit: { select: { id: true, tipus: true, codi: true, nom: true } },
  tipusCarrec: { select: { id: true, clau: true, nom: true, categoria: true } },
  eleccio: { select: { id: true, tipus: true, nom: true, data: true } },
} satisfies Prisma.AtlesRegidorInclude;

export function vistaRegidor(r: Prisma.AtlesRegidorGetPayload<{ include: typeof includeRegidor }>, perm: PermisosAtlesEfectius): AtlesRegidor {
  return {
    id: r.id,
    ambit: ambitRef(r.ambit),
    nom: r.nom,
    personaId: potVeure(perm.persones) || potVeure(perm.organs) ? r.personaId : null,
    tipusCarrec: r.tipusCarrec,
    eleccio: r.eleccio ? { id: r.eleccio.id, tipus: r.eleccio.tipus, nom: r.eleccio.nom, data: r.eleccio.data.toISOString().slice(0, 10) } : null,
    govern: r.govern,
    estat: r.estat,
    dataAlta: dia(r.dataAlta),
    dataBaixa: dia(r.dataBaixa),
    motiuBaixa: r.motiuBaixa,
    mandatNum: r.mandatNum,
    municipiRegidorId: r.municipiRegidorId,
    notes: r.notes,
  };
}

export function vistaObjectiu(
  o: { id: string; ambitId: string; eleccioId: string | null; tipus: AtlesObjectiu["tipus"]; valorObjectiu: number; dataLimit: Date | null; responsableUserId: string | null; notes: string | null; assolitAt: Date | null },
  ctx: ContextAtles
): AtlesObjectiu {
  const a = ctx.ambits.get(o.ambitId);
  return {
    id: o.id,
    ambit: a ? ambitRef(a) : { id: o.ambitId, tipus: "ALTRE", codi: o.ambitId, nom: o.ambitId },
    eleccioId: o.eleccioId,
    tipus: o.tipus,
    valorObjectiu: o.valorObjectiu,
    dataLimit: dia(o.dataLimit),
    responsableUserId: o.responsableUserId,
    notes: o.notes,
    assolitAt: iso(o.assolitAt),
    progres: progresObjectiu(ctx, { id: o.id, ambitId: o.ambitId, eleccioId: o.eleccioId, tipus: o.tipus, valorObjectiu: o.valorObjectiu, dataLimit: o.dataLimit, assolitAt: o.assolitAt }),
  };
}

export function vistaActivitat(
  x: { id: string; ambitId: string; organId: string | null; tipus: AtlesActivitat["tipus"]; titol: string | null; text: string; data: Date; properaAccio: string | null; venciment: Date | null; feta: boolean; privada: boolean; autorId: string | null; autorNom: string | null },
  ambits: ReadonlyMap<string, AmbitNode>,
  perm: PermisosAtlesEfectius,
  userId: string
): AtlesActivitat {
  const a = ambits.get(x.ambitId);
  const amagat = x.privada && !potVeure(perm.persones) && x.autorId !== userId;
  return {
    id: x.id,
    ambit: a ? ambitRef(a) : { id: x.ambitId, tipus: "ALTRE", codi: x.ambitId, nom: x.ambitId },
    organId: x.organId,
    tipus: x.tipus,
    titol: amagat ? null : x.titol,
    text: amagat ? null : x.text,
    data: x.data.toISOString(),
    properaAccio: amagat ? null : x.properaAccio,
    venciment: iso(x.venciment),
    feta: x.feta,
    privada: x.privada,
    autorNom: x.autorNom,
    propia: x.autorId === userId,
  };
}

export function vistaAlerta(a: Alerta & { gestio?: { estat: string; assignadaA: string | null; ajornadaFins: Date | null; motiu: string | null } | null; oculta?: boolean }, ambits: ReadonlyMap<string, AmbitNode>): AtlesAlerta {
  const am = a.ambitId ? ambits.get(a.ambitId) : null;
  return {
    clau: a.clau,
    regla: a.regla,
    severitat: a.severitat,
    ambit: am ? ambitRef(am) : null,
    titol: a.titol,
    detall: a.detall,
    objecte: a.objecte,
    dataLimit: a.dataLimit,
    ref: a.ref,
    gestio: a.gestio ? { estat: a.gestio.estat as AtlesGestioAlerta, assignadaA: a.gestio.assignadaA, ajornadaFins: dia(a.gestio.ajornadaFins), motiu: a.gestio.motiu } : null,
    oculta: !!a.oculta,
  };
}

/** Comprova que una persona existeix (i retorna l'àmbit) abans d'assignar-la. */
export async function personaExisteix(id: string | null | undefined): Promise<boolean> {
  if (!id) return true;
  const p = await prisma.atlesPersona.findUnique({ where: { id }, select: { id: true, anonimitzada: true } });
  return !!p && !p.anonimitzada;
}

/** Implantació d'un àmbit (estat efectiu i calculat, indicadors) per al contracte. */
export function vistaImplantacio(
  ctx: ContextAtles,
  ambitId: string,
  row: { resum: string | null; motiuManual: string | null; responsableUserId: string | null; revisio: number; updatedAt: Date } | null,
  perm: PermisosAtlesEfectius
): AtlesImplantacio {
  const llindar = ctx.ix.dades.parametres.llindarComptadors;
  const ind = indicadorsDe(ctx, ambitId);
  const est = estatDe(ctx, ambitId);
  const impl = ctx.ix.dades.implantacions.get(ambitId);
  const cobert = impl?.cobertPerAmbitId ? ctx.ambits.get(impl.cobertPerAmbitId) : null;
  return {
    ambitId,
    estat: estatRef(est.estat),
    estatCalculat: estatRef(est.calculat),
    manual: est.manual,
    motiuManual: row?.motiuManual ?? null,
    suggeriment: est.suggeriment,
    prioritat: impl?.prioritat ?? null,
    etiquetes: impl?.etiquetes ?? [],
    cobertPer: cobert ? ambitRef(cobert) : null,
    resum: row?.resum ?? null,
    responsableUserId: row?.responsableUserId ?? null,
    revisio: row?.revisio ?? 0,
    actualitzat: iso(row?.updatedAt),
    indicadors: {
      contactes: comptador(ind.contactes, llindar, perm),
      afiliats: comptador(ind.afiliats, llindar, perm),
      militantsJoves: comptador(ind.joves, llindar, perm),
      responsable: ind.responsable,
      diesActivitat: ind.diesActivitat,
      organConstituit: ind.organConstituit,
      quadreComplet: ind.quadreComplet,
      capDeLlista: ind.capDeLlista,
      capConfirmat: ind.capConfirmat,
      llistaCompleta: ind.llistaCompleta,
      regidors: ind.regidors,
      govern: ind.govern,
      alcaldia: ind.alcaldia,
    },
  };
}
