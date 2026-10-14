/**
 * Atles — càrrega de la instantània de dades de la BD (servidor).
 *
 * Una sola passada de consultes (~20, en paral·lel) produeix DadesAtles, sobre la qual
 * treballen tots els càlculs purs (estat, alertes, agregats, mapa…).
 *
 * Memòria cau en procés, per elecció:
 *  - s'invalida a cada escriptura de l'Atles (invalidaAtles(), cridat per despresDeCanvi);
 *  - fresca TTL (30 s); després, i fins a TTL_OBSOLETA, se serveix l'obsoleta i es
 *    recarrega en segon pla (stale-while-revalidate), de manera que les escriptures
 *    d'altres mòduls (jovent, espais municipals…) es veuen com a molt en ~30 s;
 *  - una sola càrrega simultània per clau (single-flight): el mapa, la taula i els KPI
 *    que el frontend demana alhora comparteixen la mateixa passada de consultes.
 * Si els catàlegs encara no s'han sembrat, s'usen els valors per defecte.
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { arbreAtles } from "./atles-access";
import { resolMunicipiPerNom } from "./territori-catalunya";
import { catalegPerDefecte } from "./atles-defaults";
import {
  parametresDe,
  type Cataleg,
  type CriteriEstat,
  type DadesAtles,
  type EleccioDada,
  type ImplantacioDada,
  type NivellOrganic,
  type ResultatDada,
} from "./atles-model";
import type { PersonaMinima } from "./atles-privacitat";
import type { AtlesEleccioRef } from "./atles-contracte";

/** Columnes mínimes dels càrrecs vigents (sense notes ni documents). */
const SELECT_CARREC = { id: true, tipusCarrecId: true, organId: true, ambitId: true, personaId: true, estat: true, dataInici: true, dataFi: true, vacantDes: true, mandatNum: true } as const;

const TTL = 30 * 1000;
/** Més enllà d'aquest temps no se serveix l'obsoleta: es torna a carregar esperant. */
const TTL_OBSOLETA = 10 * 60 * 1000;
const DIES_RETROCES = 90;

export interface InstantaniaAtles {
  dades: DadesAtles;
  /** Persones referenciades (caps de llista) per mostrar-ne el nom segons permisos */
  persones: Map<string, PersonaMinima>;
  eleccioResultats: AtlesEleccioRef | null;
  carregadaA: number;
  /** Versió de la memòria quan es va començar a carregar (per a ETag i claus) */
  versio: number;
}

const cache = new Map<string, InstantaniaAtles>();
const enCurs = new Map<string, Promise<InstantaniaAtles>>();
let versio = 0;

export function invalidaAtles(): void {
  versio++;
  cache.clear();
  enCurs.clear();
}

/** Versió actual de la memòria (augmenta a cada invalidació). */
export function versioAtles(): number {
  return versio;
}

function carregaUnica(clau: string, opts: { eleccioId?: string | null }): Promise<InstantaniaAtles> {
  const pendent = enCurs.get(clau);
  if (pendent) return pendent;
  const v = versio;
  const p = carregaDades(opts, v)
    .then((inst) => {
      if (v === versio) cache.set(clau, inst);
      return inst;
    })
    .finally(() => {
      if (enCurs.get(clau) === p) enCurs.delete(clau);
    });
  enCurs.set(clau, p);
  return p;
}

export async function instantaniaAtles(opts: { eleccioId?: string | null } = {}): Promise<InstantaniaAtles> {
  const clau = opts.eleccioId ?? "__activa__";
  const hit = cache.get(clau);
  if (hit) {
    const edat = Date.now() - hit.carregadaA;
    if (edat < TTL) return hit;
    if (edat < TTL_OBSOLETA) {
      // Obsoleta però servible: es recarrega en segon pla i es respon de seguida
      carregaUnica(clau, opts).catch((err) => logger.warn({ err: String(err) }, "[atles] Error recarregant la instantània en segon pla"));
      return hit;
    }
  }
  return carregaUnica(clau, opts);
}

async function carregaCataleg(): Promise<Cataleg> {
  const [estats, estatsCand, tipusOrgan, tipusCarrec, quadre, regles] = await Promise.all([
    prisma.atlesEstatImplantacio.findMany({ orderBy: { ordre: "asc" } }),
    prisma.atlesEstatCandidatura.findMany({ orderBy: { ordre: "asc" } }),
    prisma.atlesTipusOrgan.findMany({ orderBy: { ordre: "asc" } }),
    prisma.atlesTipusCarrec.findMany({ orderBy: { ordre: "asc" } }),
    prisma.atlesQuadreMinim.findMany({ orderBy: { ordre: "asc" } }),
    prisma.atlesReglaAlerta.findMany({ orderBy: { ordre: "asc" } }),
  ]);
  const def = catalegPerDefecte();
  return {
    estats: estats.length
      ? estats.map((e) => ({ id: e.id, clau: e.clau, nom: e.nom, descripcio: e.descripcio, ordre: e.ordre, color: e.color, criteris: (Array.isArray(e.criteris) ? e.criteris : []) as unknown as CriteriEstat[], presencia: e.presencia, actiu: e.actiu }))
      : def.estats,
    estatsCandidatura: estatsCand.length
      ? estatsCand.map((e) => ({ id: e.id, clau: e.clau, nom: e.nom, ordre: e.ordre, color: e.color, fase: e.fase, transicions: e.transicions, terminiDies: e.terminiDies, actiu: e.actiu }))
      : def.estatsCandidatura,
    tipusOrgan: tipusOrgan.length
      ? tipusOrgan.map((t) => ({ id: t.id, clau: t.clau, nom: t.nom, nivell: t.nivell as NivellOrganic, minMembres: t.minMembres, maxMembres: t.maxMembres, membresImparell: t.membresImparell, mandatMesos: t.mandatMesos, maxMandats: t.maxMandats, reunioCadaDies: t.reunioCadaDies, constitueixAgrupacio: t.constitueixAgrupacio, minAfiliats: t.minAfiliats, actiu: t.actiu }))
      : def.tipusOrgan,
    tipusCarrec: tipusCarrec.length
      ? tipusCarrec.map((t) => ({ id: t.id, clau: t.clau, nom: t.nom, categoria: t.categoria, nivells: t.nivells as NivellOrganic[], electe: t.electe, public: t.public, multiple: t.multiple, actiu: t.actiu }))
      : def.tipusCarrec,
    quadre: tipusOrgan.length ? quadre.map((q) => ({ tipusOrganId: q.tipusOrganId, tipusCarrecId: q.tipusCarrecId, obligatori: q.obligatori, minim: q.minim, maxim: q.maxim, ordre: q.ordre, actiu: q.actiu })) : def.quadre,
    regles: regles.length
      ? regles.map((r) => ({ clau: r.clau, nom: r.nom, severitat: r.severitat, activa: r.activa, notificar: r.notificar, parametres: (r.parametres && typeof r.parametres === "object" && !Array.isArray(r.parametres) ? r.parametres : {}) as Record<string, unknown>, refEstatuts: r.refEstatuts }))
      : def.regles,
  };
}

/** Elecció activa (la més propera de les marcades com a actives) o la indicada. */
export async function eleccioDe(eleccioId?: string | null): Promise<EleccioDada | null> {
  const e = eleccioId
    ? await prisma.atlesEleccio.findUnique({ where: { id: eleccioId } })
    : await prisma.atlesEleccio.findFirst({ where: { activa: true }, orderBy: { data: "asc" } });
  if (!e) return null;
  return { id: e.id, tipus: e.tipus, nom: e.nom, data: e.data, dataConvocatoria: e.dataConvocatoria, reglaParitat: e.reglaParitat, calendari: e.calendari };
}

async function carregaDades(opts: { eleccioId?: string | null }, versioCarrega: number): Promise<InstantaniaAtles> {
  const avui = new Date();
  const [{ ambits }, cataleg, parametresFiles, eleccio] = await Promise.all([
    arbreAtles(),
    carregaCataleg(),
    prisma.atlesParametre.findMany({ select: { clau: true, valor: true } }),
    eleccioDe(opts.eleccioId),
  ]);
  const parametres = parametresDe(parametresFiles);
  const tallRetroces = new Date(avui.getTime() - DIES_RETROCES * 86400000);

  const [
    implantacions,
    persones,
    afiliats,
    recomptes,
    joves,
    activitat,
    reunions,
    organs,
    carrecsTerritorials,
    candidatures,
    regidors,
    objectius,
    historialAnterior,
    personesSenseAmbit,
    jovesSenseIne,
    representants,
    eleccioRes,
  ] = await Promise.all([
    prisma.atlesImplantacio.findMany({ select: { ambitId: true, motiuManual: true, estatClau: true, prioritat: true, etiquetes: true, cobertPerAmbitId: true, responsableUserId: true, revisio: true, updatedAt: true, estatManual: { select: { clau: true } } } }),
    prisma.atlesPersona.groupBy({ by: ["ambitId"], where: { baixa: null, anonimitzada: false, ambitId: { not: null } }, _count: { _all: true } }),
    prisma.atlesPersona.groupBy({ by: ["ambitId"], where: { baixa: null, anonimitzada: false, afiliat: true, ambitId: { not: null } }, _count: { _all: true } }),
    prisma.atlesRecompte.findMany({ orderBy: { data: "desc" }, distinct: ["ambitId", "tipus"], select: { ambitId: true, tipus: true, valor: true } }),
    prisma.militantJove.groupBy({ by: ["municipiIne"], where: { estat: { not: "BAIXA" }, municipiIne: { not: null } }, _count: { _all: true } }),
    prisma.atlesActivitat.groupBy({ by: ["ambitId"], where: { data: { lte: avui } }, _max: { data: true } }),
    prisma.atlesActivitat.groupBy({ by: ["organId"], where: { tipus: "REUNIO", organId: { not: null }, data: { lte: avui } }, _max: { data: true } }),
    prisma.atlesOrgan.findMany({
      where: { estat: { not: "DISSOLT" } },
      select: {
        id: true, tipusId: true, ambitId: true, nom: true, estat: true, dataConstitucio: true, dataEleccio: true, dataFiMandat: true,
        carrecs: { where: { dataFi: null }, select: SELECT_CARREC },
        ambitsCoberts: { select: { ambitId: true } },
      },
    }),
    prisma.atlesCarrec.findMany({ where: { organId: null, dataFi: null }, select: SELECT_CARREC }),
    eleccio
      ? prisma.atlesCandidatura.findMany({
          where: { eleccioId: eleccio.id },
          select: {
            id: true, ambitId: true, capDeLlistaId: true, capConfirmat: true, primaries: true, dataDesignacio: true,
            estat: { select: { clau: true } },
            candidats: { select: { id: true, personaId: true, ordre: true, suplent: true, estat: true, acceptacioSignada: true, elegibilitatVerificada: true, excepcioMilitancia: true, persona: { select: { sexe: true } } } },
          },
        })
      : Promise.resolve([]),
    prisma.atlesRegidor.findMany({ where: { estat: { not: "BAIXA" }, dataBaixa: null }, select: { id: true, ambitId: true, personaId: true, nom: true, govern: true, estat: true, mandatNum: true, dataBaixa: true, tipusCarrec: { select: { clau: true } } } }),
    prisma.atlesObjectiu.findMany({ select: { id: true, ambitId: true, eleccioId: true, tipus: true, valorObjectiu: true, dataLimit: true, assolitAt: true } }),
    prisma.atlesImplantacioHistorial.findMany({ where: { data: { lte: tallRetroces } }, orderBy: { data: "desc" }, distinct: ["ambitId"], select: { ambitId: true, estatNou: true } }),
    prisma.atlesPersona.count({ where: { baixa: null, anonimitzada: false, ambitId: null } }),
    prisma.militantJove.count({ where: { estat: { not: "BAIXA" }, municipiIne: null } }),
    eleccio
      ? prisma.atlesCarrec.count({ where: { dataFi: null, personaId: { not: null }, estat: { in: ["OCUPAT", "EN_FUNCIONS"] }, tipusCarrec: { clau: "REPRESENTANT_GENERAL" } } })
      : Promise.resolve(0),
    // Elecció de referència per als resultats: la més recent ja celebrada amb resultats
    prisma.atlesEleccio.findFirst({ where: { data: { lte: avui }, resultats: { some: {} } }, orderBy: { data: "desc" }, select: { id: true, tipus: true, nom: true, data: true } }),
  ]);

  // Militants joves encara sense INE: es resolen al vol (només els noms segurs) perquè el
  // mapa els compti des del primer moment; la conciliació/cron els desa a la BD.
  const jovesPerAmbit = new Map<string, number>(joves.filter((j) => j.municipiIne).map((j) => [`M${j.municipiIne}`, j._count._all]));
  if (jovesSenseIne > 0) {
    const pendents = await prisma.militantJove.groupBy({ by: ["municipi", "comarca"], where: { estat: { not: "BAIXA" }, municipiIne: null }, _count: { _all: true } });
    for (const p of pendents) {
      const { municipi } = resolMunicipiPerNom(p.municipi, { comarca: p.comarca });
      if (municipi) jovesPerAmbit.set(`M${municipi.ine}`, (jovesPerAmbit.get(`M${municipi.ine}`) ?? 0) + p._count._all);
    }
  }

  const resultatsFiles = eleccioRes
    ? await prisma.atlesResultat.findMany({ where: { eleccioId: eleccioRes.id }, select: { ambitId: true, vots: true, percentatge: true, regidors: true } })
    : [];

  // Persones de les candidatures (requisits art. 99) i caps de llista (noms)
  const idsCandidats = new Set<string>();
  const idsCaps = new Set<string>();
  for (const c of candidatures) {
    if (c.capDeLlistaId) idsCaps.add(c.capDeLlistaId);
    for (const x of c.candidats) idsCandidats.add(x.personaId);
  }
  const personesRef = idsCandidats.size || idsCaps.size
    ? await prisma.atlesPersona.findMany({
        where: { id: { in: [...new Set([...idsCandidats, ...idsCaps])] } },
        select: { id: true, nom: true, cognoms: true, sexe: true, anonimitzada: true, visibilitat: true, ambitId: true, afiliat: true, dataAfiliacio: true, quotaAlDia: true, baixa: true },
      })
    : [];

  const mapaImpl = new Map<string, ImplantacioDada>(
    implantacions.map((i) => [
      i.ambitId,
      { ambitId: i.ambitId, estatManualClau: i.estatManual?.clau ?? null, motiuManual: i.motiuManual, estatClau: i.estatClau, prioritat: i.prioritat, etiquetes: i.etiquetes, cobertPerAmbitId: i.cobertPerAmbitId, responsableUserId: i.responsableUserId, revisio: i.revisio, updatedAt: i.updatedAt },
    ])
  );
  const mapaPersones = new Map<string, { total: number; afiliats: number }>();
  for (const p of persones) if (p.ambitId) mapaPersones.set(p.ambitId, { total: p._count._all, afiliats: 0 });
  for (const p of afiliats) if (p.ambitId) mapaPersones.set(p.ambitId, { total: mapaPersones.get(p.ambitId)?.total ?? p._count._all, afiliats: p._count._all });
  const mapaRecomptes = new Map<string, { afiliats?: number; simpatitzants?: number; contactes?: number }>();
  for (const r of recomptes) {
    const x = mapaRecomptes.get(r.ambitId) ?? {};
    if (r.tipus === "AFILIATS") x.afiliats = r.valor;
    else if (r.tipus === "SIMPATITZANTS") x.simpatitzants = r.valor;
    else if (r.tipus === "CONTACTES") x.contactes = r.valor;
    mapaRecomptes.set(r.ambitId, x);
  }
  const ultimaReunio = new Map(reunions.filter((r) => r.organId).map((r) => [r.organId as string, r._max.data]));

  const dades: DadesAtles = {
    avui,
    ambits,
    cataleg,
    parametres,
    implantacions: mapaImpl,
    persones: mapaPersones,
    recomptes: mapaRecomptes,
    joves: jovesPerAmbit,
    activitat: new Map(activitat.filter((a) => a._max.data).map((a) => [a.ambitId, a._max.data as Date])),
    organs: organs.map((o) => ({
      id: o.id,
      tipusId: o.tipusId,
      ambitId: o.ambitId,
      nom: o.nom,
      estat: o.estat,
      dataConstitucio: o.dataConstitucio,
      dataEleccio: o.dataEleccio,
      dataFiMandat: o.dataFiMandat,
      ambitsCoberts: o.ambitsCoberts.map((a) => a.ambitId),
      carrecs: o.carrecs.map((c) => ({ id: c.id, tipusCarrecId: c.tipusCarrecId, organId: c.organId, ambitId: c.ambitId, personaId: c.personaId, estat: c.estat, dataInici: c.dataInici, dataFi: c.dataFi, vacantDes: c.vacantDes, mandatNum: c.mandatNum })),
      ultimaReunio: ultimaReunio.get(o.id) ?? null,
    })),
    carrecsTerritorials: carrecsTerritorials.map((c) => ({ id: c.id, tipusCarrecId: c.tipusCarrecId, organId: null, ambitId: c.ambitId, personaId: c.personaId, estat: c.estat, dataInici: c.dataInici, dataFi: c.dataFi, vacantDes: c.vacantDes, mandatNum: c.mandatNum })),
    eleccio,
    candidatures: candidatures.map((c) => ({
      id: c.id,
      ambitId: c.ambitId,
      estatClau: c.estat.clau,
      capDeLlistaId: c.capDeLlistaId,
      capConfirmat: c.capConfirmat,
      primaries: c.primaries,
      dataDesignacio: c.dataDesignacio,
      candidats: c.candidats.map((x) => ({ id: x.id, personaId: x.personaId, ordre: x.ordre, suplent: x.suplent, sexe: x.persona.sexe, estat: x.estat, acceptacioSignada: x.acceptacioSignada, elegibilitatVerificada: x.elegibilitatVerificada, excepcioMilitancia: x.excepcioMilitancia })),
    })),
    regidors: regidors.map((r) => ({ id: r.id, ambitId: r.ambitId, personaId: r.personaId, nom: r.nom, tipusCarrecClau: r.tipusCarrec?.clau ?? null, govern: r.govern, estat: r.estat, mandatNum: r.mandatNum, dataBaixa: r.dataBaixa })),
    personesInfo: new Map(personesRef.filter((p) => idsCandidats.has(p.id)).map((p) => [p.id, { id: p.id, ambitId: p.ambitId, afiliat: p.afiliat, dataAfiliacio: p.dataAfiliacio, quotaAlDia: p.quotaAlDia, baixa: p.baixa }])),
    objectius: objectius.map((o) => ({ id: o.id, ambitId: o.ambitId, eleccioId: o.eleccioId, tipus: o.tipus, valorObjectiu: o.valorObjectiu, dataLimit: o.dataLimit, assolitAt: o.assolitAt })),
    resultats: new Map<string, ResultatDada>(resultatsFiles.map((r) => [r.ambitId, { ambitId: r.ambitId, vots: r.vots, percentatge: r.percentatge, regidors: r.regidors }])),
    estatAnterior: new Map(historialAnterior.map((h) => [h.ambitId, h.estatNou])),
    qualitat: { personesSenseAmbit, jovesSenseIne },
    representantsGenerals: representants,
  };
  return {
    dades,
    persones: new Map(personesRef.map((p) => [p.id, { id: p.id, nom: p.nom, cognoms: p.cognoms, sexe: p.sexe, anonimitzada: p.anonimitzada, visibilitat: p.visibilitat }])),
    eleccioResultats: eleccioRes ? { id: eleccioRes.id, tipus: eleccioRes.tipus, nom: eleccioRes.nom, data: eleccioRes.data.toISOString().slice(0, 10) } : null,
    carregadaA: Date.now(),
    versio: versioCarrega,
  };
}

/**
 * Registra a l'historial els canvis d'estat efectiu (calculat o manual) que encara no
 * s'hi han desat: compara amb AtlesImplantacio.estatClau. Es crida després de cada
 * canvi i des del cron diari. Retorna quants canvis ha registrat.
 */
export async function registraCanvisEstat(
  estats: ReadonlyMap<string, { clau: string; manual: boolean } | null>,
  implantacions: ReadonlyMap<string, ImplantacioDada>,
  opts: { ambitIds?: ReadonlyArray<string>; autorId?: string | null; motiu?: string | null; estatMinim?: string } = {}
): Promise<number> {
  const ids = opts.ambitIds ?? [...estats.keys()];
  let n = 0;
  for (const id of ids) {
    const e = estats.get(id);
    if (!e) continue;
    const impl = implantacions.get(id);
    const abans = impl?.estatClau ?? null;
    if (abans === e.clau) continue;
    // Sense fila i a l'estat mínim: no cal crear res
    if (!impl && opts.estatMinim && e.clau === opts.estatMinim) continue;
    try {
      await prisma.$transaction([
        prisma.atlesImplantacio.upsert({ where: { ambitId: id }, update: { estatClau: e.clau }, create: { ambitId: id, estatClau: e.clau } }),
        prisma.atlesImplantacioHistorial.create({ data: { ambitId: id, estatAbans: abans, estatNou: e.clau, manual: e.manual, motiu: opts.motiu ?? (e.manual ? null : "Canvi calculat a partir de les dades"), autorId: opts.autorId ?? null } }),
      ]);
      n++;
    } catch (err) {
      logger.warn({ err: String(err), ambitId: id }, "[atles] No s'ha pogut registrar el canvi d'estat");
    }
  }
  return n;
}
