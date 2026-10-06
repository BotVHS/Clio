/**
 * Sincronització de les iniciatives parlamentàries (radar + tramitació +
 * terminis automàtics). NOMÉS servidor.
 *
 * Dues fonts (registre a lib/parlament-sync-fonts.ts):
 *
 *  - «iniciatives» (DIARIA): escombrat incremental del cercador d'expedients de
 *    la legislatura (pàgines de 500, de la més recent enrere fins a trobar zona
 *    ja coneguda), represa de la càrrega inicial (fins a N pàgines per execució),
 *    enriquiment amb l'API JSON (situació, cloenda, descriptors...) de les
 *    iniciatives noves o obertes, i tràmits (APEX) de les pròpies i seguides.
 *  - «iniciatives-actives» (HORARIA): la primera pàgina del cercador (novetats)
 *    i els tràmits de les pròpies i seguides obertes que fa més temps que no es
 *    consulten (poques per hora).
 *
 * Els terminis («N dies hàbils (del … al …)») es desen a TerminiParlamentari amb
 * font AUTO i externalId "parl:<espaiId>:<numTram>:<n>", només per a les
 * iniciatives que la configuració de l'espai indica (pròpies i/o seguides).
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { esGrupPropi } from "./parlament-composicio";
import { cercaExpedients, concurrenciaCanal, expedientApi, fitxaExpedient } from "./parlament-siap";
import { perCadaConcurrent } from "./parlament-pool-core";
import { codisSiap } from "./parlament-siap-api";
import { dataUtc, tipologiaDeTram, urlFitxaExpedient, type ExpedientLlista, type TramitExpedient } from "./parlament-siap-core";
import {
  CLOENDA_CODIS,
  ESTATS_INICIATIVA,
  PROCEDIMENT_CODIS,
  SITUACIO_CODIS,
  clausTramits,
  estatIniciativa,
  externalIdTermini,
  hashTramits,
  identificaProponents,
  nomTipologia,
  prefixExternalIniciativa,
  publicacionsDeTramits,
  terminisDeTramits,
  type DiputatRef,
  type GrupRef,
} from "./parlament-iniciatives-core";
import {
  afegeixError,
  llegeixConfigSync,
  resultatBuit,
  volTerminis,
  type ContextSync,
  type FontSync,
  type ResultatSync,
} from "./parlament-sync-tipus";

const PAGINA = 500;
const DIA = 86_400_000;

// ─── Context de l'espai (composició per identificar proponents) ──────────────

interface ContextEspai {
  espaiId: string;
  legislatura: string;
  grups: GrupRef[];
  diputats: DiputatRef[];
  grupsPropis: Set<string>;
}

async function contextEspai(espaiId: string, legislatura: string): Promise<ContextEspai> {
  const espai = await prisma.espaiParlamentari.findUniqueOrThrow({ where: { id: espaiId }, select: { grupPropi: true } });
  const [grups, diputats] = await Promise.all([
    prisma.parlamentGrup.findMany({ where: { espaiId, legislatura }, select: { id: true, codi: true, nom: true, sigles: true, propi: true } }),
    prisma.parlamentDiputat.findMany({ where: { espaiId, legislatura }, select: { codi: true, nomComplet: true, grup: { select: { codi: true } } } }),
  ]);
  const grupsPropis = new Set(grups.filter((g) => g.propi || esGrupPropi(g, espai.grupPropi)).map((g) => g.codi));
  return {
    espaiId,
    legislatura,
    grups: grups.map((g) => ({ codi: g.codi, nom: g.nom, sigles: g.sigles, propi: grupsPropis.has(g.codi) })),
    diputats: diputats.map((d) => ({ codi: d.codi, nomComplet: d.nomComplet, grupCodi: d.grup?.codi ?? null })),
    grupsPropis,
  };
}

function proponentsDe(ce: ContextEspai, text: string | null) {
  const p = identificaProponents(text, ce.grups, ce.diputats);
  return { proponentsGrups: p.grups, proponentsDiputats: p.diputats, propia: p.grups.some((g) => ce.grupsPropis.has(g)) };
}

// ─── Llistat (cercador d'expedients) ─────────────────────────────────────────

/**
 * Desa una pàgina del cercador: crea les noves i actualitza les que han canviat
 * (títol, comissió, proponents). Retorna quantes eren noves.
 */
export async function desaPaginaLlistat(ce: ContextEspai, files: ExpedientLlista[], r: ResultatSync): Promise<{ noves: number; conegudes: number }> {
  if (!files.length) return { noves: 0, conegudes: 0 };
  const existents = await prisma.parlamentIniciativa.findMany({
    where: { espaiId: ce.espaiId, legislatura: ce.legislatura, numTram: { in: files.map((f) => f.numTram) } },
    select: { id: true, numTram: true, titol: true, organ: true, proponents: true, dataObertura: true, propia: true, proponentsGrups: true, raw: true },
  });
  const perTram = new Map(existents.map((e) => [e.numTram, e]));
  const noves: Prisma.ParlamentIniciativaCreateManyInput[] = [];
  let conegudes = 0;
  for (const f of files) {
    const e = perTram.get(f.numTram);
    const prop = proponentsDe(ce, f.proponents);
    if (!e) {
      noves.push({
        espaiId: ce.espaiId,
        legislatura: ce.legislatura,
        numTram: f.numTram,
        tipologia: tipologiaDeTram(f.numTram),
        tipologiaNom: nomTipologia(tipologiaDeTram(f.numTram)),
        titol: f.titol || f.numTram,
        dataObertura: dataUtc(f.dataObertura),
        proponents: f.proponents,
        organ: f.comissio,
        url: urlFitxaExpedient(f.numTram),
        ...prop,
        raw: ambRaw(null, "llistat", f),
      });
      continue;
    }
    conegudes++;
    const canvis = canvisFilaLlistat(e, f, prop);
    if (canvis) {
      await prisma.parlamentIniciativa.update({ where: { id: e.id }, data: { ...canvis, raw: ambRaw(e.raw, "llistat", f) } });
      r.actualitzats++;
    }
  }
  if (noves.length) {
    const c = await prisma.parlamentIniciativa.createMany({ data: noves, skipDuplicates: true });
    r.creats += c.count;
  }
  return { noves: noves.length, conegudes };
}

/**
 * Canvis a aplicar a una iniciativa ja desada a partir d'una fila del cercador
 * (null si no n'hi ha cap). Pur: el mateix llistat dues vegades no canvia res.
 */
export function canvisFilaLlistat(
  e: { titol: string; organ: string | null; proponents: string | null; dataObertura: Date | null; propia: boolean; proponentsGrups: string[] },
  f: ExpedientLlista,
  prop: { proponentsGrups: string[]; proponentsDiputats: string[]; propia: boolean }
): Prisma.ParlamentIniciativaUpdateInput | null {
  const canvis: Prisma.ParlamentIniciativaUpdateInput = {};
  if (f.titol && f.titol !== e.titol) canvis.titol = f.titol;
  if (f.comissio && f.comissio !== e.organ) canvis.organ = f.comissio;
  if (f.proponents && f.proponents !== e.proponents) Object.assign(canvis, { proponents: f.proponents }, prop);
  else if (f.proponents && (prop.propia !== e.propia || prop.proponentsGrups.join() !== e.proponentsGrups.join())) Object.assign(canvis, prop);
  if (!e.dataObertura && f.dataObertura) canvis.dataObertura = dataUtc(f.dataObertura);
  return Object.keys(canvis).length ? canvis : null;
}

interface EstatEscombrat {
  backfillOffset: number;
  backfillComplet: boolean;
}

async function estatEscombrat(espaiId: string, legislatura: string): Promise<EstatEscombrat> {
  const darrera = await prisma.parlamentSincronitzacio.findFirst({
    where: { espaiId, font: "iniciatives", estat: { in: ["OK", "AMB_ERRORS", "PARCIAL"] } },
    orderBy: { inici: "desc" },
    select: { resultat: true },
  });
  const det = ((darrera?.resultat as { detalls?: Record<string, unknown> } | null)?.detalls ?? {}) as Record<string, unknown>;
  if (det.legislatura !== legislatura) return { backfillOffset: 0, backfillComplet: false };
  return { backfillOffset: Number(det.backfillOffset) || 0, backfillComplet: det.backfillComplet === true };
}

export interface OpcionsLlistat {
  /** Pàgines màximes de l'escombrat incremental */
  maxPaginesIncremental: number;
  /** Pàgines màximes de represa de la càrrega inicial (0 = no) */
  maxPaginesBackfill: number;
  /** Mida de pàgina (proves): 15, 50, 100 o 500 */
  pagina?: 15 | 50 | 100 | 500;
}

/** Escombrat del cercador d'expedients. Retorna l'estat de la càrrega inicial. */
export async function sincronitzaLlistat(ctx: ContextSync, ce: ContextEspai, r: ResultatSync, o: OpcionsLlistat): Promise<EstatEscombrat> {
  const limit = o.pagina ?? PAGINA;
  const dataMax = (
    await prisma.parlamentIniciativa.aggregate({ where: { espaiId: ce.espaiId, legislatura: ce.legislatura }, _max: { dataObertura: true } })
  )._max.dataObertura;
  const tall = dataMax ? new Date(dataMax.getTime() - 7 * DIA) : null;

  // 1) Incremental: de la més recent enrere fins a zona coneguda
  let offset = 0;
  let fiIncremental = 0;
  // Primera càrrega (cap iniciativa desada): directament la represa, que llegeix les pàgines en paral·lel
  const maxIncremental = !tall && o.maxPaginesBackfill > 0 ? 0 : o.maxPaginesIncremental;
  for (let p = 0; p < maxIncremental; p++) {
    const files = await cercaExpedients({ legislatura: ce.legislatura, offset, limit, ordenacio: "DATA_OBERTURA_DESC", signal: ctx.signal });
    const { noves } = await desaPaginaLlistat(ce, files, r);
    ctx.log(`Llistat (recents) offset ${offset}: ${files.length} files, ${noves} noves`);
    fiIncremental = offset + files.length;
    // Escombrat contigu des de l'inici fins al final: la legislatura sencera ja hi és
    if (files.length < limit) return { backfillOffset: fiIncremental, backfillComplet: true };
    const darrera = files[files.length - 1]?.dataObertura;
    if (tall && noves === 0 && darrera && new Date(`${darrera}T00:00:00Z`) < tall) break;
    offset += limit;
  }

  // 2) Represa de la càrrega inicial (ordre descendent; els solapaments es dedupliquen)
  const estat = await estatEscombrat(ce.espaiId, ce.legislatura);
  if (estat.backfillComplet || o.maxPaginesBackfill <= 0) return estat;
  let bo = Math.max(estat.backfillOffset, fiIncremental - 20, 0);
  // Les noves que entren pel davant desplacen la llista: cada pàgina se solapa 20 files amb
  // l'anterior per no saltar-ne cap. Les pàgines es demanen en paral·lel per tandes.
  const pas = limit - 20;
  const tanda = Math.max(1, Math.min(4, concurrenciaCanal("ext")));
  for (let p = 0; p < o.maxPaginesBackfill; p += tanda) {
    const offsets = Array.from({ length: Math.min(tanda, o.maxPaginesBackfill - p) }, (_, i) => bo + i * pas);
    const pagines = await Promise.all(offsets.map((off) => cercaExpedients({ legislatura: ce.legislatura, offset: off, limit, ordenacio: "DATA_OBERTURA_DESC", signal: ctx.signal })));
    for (let i = 0; i < pagines.length; i++) {
      const files = pagines[i];
      const { noves } = await desaPaginaLlistat(ce, files, r);
      ctx.log(`Càrrega inicial offset ${offsets[i]}: ${files.length} files, ${noves} noves`);
      if (files.length < limit) return { backfillOffset: offsets[i] + files.length, backfillComplet: true };
    }
    bo += offsets.length * pas;
  }
  return { backfillOffset: bo, backfillComplet: false };
}

// ─── Detall (API JSON) ───────────────────────────────────────────────────────

/** Actualitza una iniciativa amb la fitxa de l'API JSON. Retorna fals si l'API no la troba. */
export async function enriqueixApi(ce: ContextEspai, ini: { id: string; numTram: string; tramitsAt: Date | null }, signal?: AbortSignal): Promise<boolean> {
  const e = await expedientApi(ini.numTram, signal);
  const ara = new Date();
  if (!e) {
    await prisma.parlamentIniciativa.update({ where: { id: ini.id }, data: { detallAt: ara } });
    return false;
  }
  // Mateix text que el cercador (breu) perquè el llistat i l'API no es contradiguin
  const prop = e.proponentsBreu || e.proponentsLlarg ? proponentsDe(ce, e.proponentsBreu ?? e.proponentsLlarg) : null;
  const actual = await prisma.parlamentIniciativa.findUniqueOrThrow({
    where: { id: ini.id },
    select: { situacio: true, situacioCodi: true, cloenda: true, cloendaCodi: true, raw: true },
  });
  // Etiqueta: la coneguda pel codi; si no, la de la fitxa (APEX) mentre el codi no canviï; si no, el codi
  const etiqueta = (codi: string | null, mapa: Record<string, string>, antic: string | null, codiAntic: string | null) =>
    !codi ? null : mapa[codi] ?? (codi === codiAntic && antic ? antic : codi);
  // Diccionari après (API × fitxa HTML) a més dels codis verificats
  const apresos = await codisSiap().catch(() => ({}) as Record<string, Record<string, string>>);
  const situacio = etiqueta(e.situacioCodi, { ...apresos.SITUACIO, ...SITUACIO_CODIS }, actual.situacio, actual.situacioCodi) ?? actual.situacio;
  const cloenda = etiqueta(e.cloendaCodi, { ...apresos.CLOENDA, ...CLOENDA_CODIS }, actual.cloenda, actual.cloendaCodi);
  const dataCloenda = dataUtc(e.dataCloenda);
  await prisma.parlamentIniciativa.update({
    where: { id: ini.id },
    data: {
      ...(e.titol && { titol: e.titol }),
      tipologia: e.tipologia ?? tipologiaDeTram(ini.numTram),
      titolDefinitiu: e.titolDefinitiu,
      numDefinitiu: e.numDefinitiu,
      ...(e.dataObertura && { dataObertura: dataUtc(e.dataObertura) }),
      ...(e.proponentsBreu && { proponents: e.proponentsBreu }),
      ...(prop && prop.proponentsGrups.length ? prop : {}),
      situacioCodi: e.situacioCodi,
      situacio,
      cloendaCodi: e.cloendaCodi,
      cloenda,
      dataCloenda,
      procediment: e.procedimentCodi ? PROCEDIMENT_CODIS[e.procedimentCodi] ?? e.procedimentCodi : null,
      descriptors: e.descriptors,
      numEntrada: e.numEntrada,
      estat: estatIniciativa({ situacio, situacioCodi: e.situacioCodi, cloenda, cloendaCodi: e.cloendaCodi, dataCloenda, detallAt: ara }),
      detallAt: ara,
      raw: ambRaw(actual.raw, "api", e.raw ?? e),
    },
  });
  return true;
}

// ─── Tràmits (APEX) + terminis ───────────────────────────────────────────────

/**
 * Consulta la fitxa i els tràmits d'una iniciativa (APEX), desa els tràmits
 * (upsert per clau, elimina els que ja no hi són) i sincronitza els terminis.
 * Retorna quants tràmits nous hi ha.
 */
export async function actualitzaTramits(
  espaiId: string,
  iniciativaId: string,
  opts: { signal?: AbortSignal; terminis?: boolean } = {}
): Promise<{ nous: number; canviat: boolean; terminis: number }> {
  const ini = await prisma.parlamentIniciativa.findUniqueOrThrow({
    where: { id: iniciativaId },
    select: { id: true, espaiId: true, raw: true, numTram: true, titol: true, tipologia: true, tramitsHash: true, propia: true, seguida: true, seguidaPerId: true, situacioCodi: true, cloendaCodi: true, dataCloenda: true, situacio: true, cloenda: true },
  });
  if (ini.espaiId !== espaiId) throw new Error("Iniciativa d'un altre espai");
  const { fitxa, tramits } = await fitxaExpedient(ini.numTram, { signal: opts.signal });
  const ara = new Date();
  const hash = hashTramits(tramits);
  const canviat = hash !== ini.tramitsHash;
  let nous = 0;

  const situacio = fitxa?.situacio ?? ini.situacio;
  const cloenda = fitxa?.cloenda ?? ini.cloenda;
  const dataCloenda = fitxa?.dataCloenda ? dataUtc(fitxa.dataCloenda) : ini.dataCloenda;
  const darrer = tramits[tramits.length - 1]?.descripcio ?? null;

  await prisma.$transaction(async (tx) => {
    if (canviat) {
      const claus = clausTramits(tramits);
      const existents = await tx.parlamentTramit.findMany({ where: { iniciativaId }, select: { id: true, clau: true } });
      const perClau = new Map(existents.map((e) => [e.clau, e.id]));
      for (let i = 0; i < tramits.length; i++) {
        const t = tramits[i];
        const dades = dadesTramit(t);
        const id = perClau.get(claus[i]);
        if (id) {
          await tx.parlamentTramit.update({ where: { id }, data: dades });
          perClau.delete(claus[i]);
        } else {
          await tx.parlamentTramit.create({ data: { ...dades, iniciativaId, clau: claus[i] } });
          nous++;
        }
      }
      if (perClau.size) await tx.parlamentTramit.deleteMany({ where: { id: { in: Array.from(perClau.values()) } } });
    }
    await tx.parlamentIniciativa.update({
      where: { id: iniciativaId },
      data: {
        tramitsAt: ara,
        tramitsHash: hash,
        ...(fitxa && { raw: ambRaw(ini.raw, "fitxa", fitxa) }),
        ...(canviat && { publicacions: publicacionsDeTramits(tramits) as unknown as Prisma.InputJsonValue }),
        ...(fitxa && {
          ...(fitxa.tipologiaNom && { tipologiaNom: fitxa.tipologiaNom }),
          ...(fitxa.comissio && { organNom: fitxa.comissio }),
          situacio,
          cloenda,
          dataCloenda,
          ...(fitxa.procediment && { procediment: fitxa.procediment }),
          ...(fitxa.titolDefinitiu && { titolDefinitiu: fitxa.titolDefinitiu }),
          ...(fitxa.numDefinitiu && { numDefinitiu: fitxa.numDefinitiu }),
          ...(fitxa.descriptors.length && { descriptors: fitxa.descriptors }),
        }),
        estat: estatIniciativa({ situacio, situacioCodi: ini.situacioCodi, cloenda, cloendaCodi: ini.cloendaCodi, dataCloenda, detallAt: ara, darrerTramit: darrer }),
      },
    });
  });

  let terminis = 0;
  if (opts.terminis !== false) terminis = await sincronitzaTerminisIniciativa(espaiId, iniciativaId, tramits);
  return { nous, canviat, terminis };
}

function dadesTramit(t: TramitExpedient) {
  return {
    ordre: t.ordre,
    data: dataUtc(t.data),
    descripcio: t.descripcio.slice(0, 1000),
    observacions: t.observacions?.slice(0, 2000) ?? null,
    terminiInici: dataUtc(t.termini?.inici ?? null),
    terminiFi: dataUtc(t.termini?.fi ?? null),
    terminiDies: t.termini?.dies ?? null,
    organ: t.organ,
    numSessio: t.numSessio,
    numReunio: t.numReunio,
    publicacio: t.publicacio?.text ?? null,
    documentUrl: t.document?.url ?? null,
    raw: t as unknown as Prisma.InputJsonValue,
  };
}

/**
 * Registre font complet d'una iniciativa: { llistat, api, fitxa } amb la darrera
 * versió de cada font (cap camp del Parlament es perd encara que no el fem servir).
 */
function ambRaw(actual: Prisma.JsonValue | null | undefined, clau: "llistat" | "api" | "fitxa", valor: unknown): Prisma.InputJsonValue {
  const base = actual && typeof actual === "object" && !Array.isArray(actual) ? (actual as Record<string, unknown>) : {};
  return JSON.parse(JSON.stringify({ ...base, [clau]: valor, [`${clau}At`]: new Date().toISOString() })) as Prisma.InputJsonValue;
}

/**
 * Crea o actualitza els terminis AUTO d'una iniciativa (segons la configuració
 * de l'espai) i elimina els futurs que ja no toquen (p. ex. si es deixa de seguir).
 * Només es creen terminis nous que vencen d'aquí a 30 dies enrere com a molt.
 */
export async function sincronitzaTerminisIniciativa(
  espaiId: string,
  iniciativaId: string,
  tramitsParsejats?: Array<{ data: string | null; descripcio: string; publicacio?: { text: string } | null; termini: TramitExpedient["termini"] }>
): Promise<number> {
  const [espai, ini] = await Promise.all([
    prisma.espaiParlamentari.findUniqueOrThrow({ where: { id: espaiId }, select: { syncConfig: true } }),
    prisma.parlamentIniciativa.findUniqueOrThrow({
      where: { id: iniciativaId },
      select: { numTram: true, titol: true, tipologia: true, propia: true, seguida: true, seguidaPerId: true, tramits: { orderBy: { ordre: "asc" } } },
    }),
  ]);
  const prefix = prefixExternalIniciativa(espaiId, ini.numTram);
  const ara = new Date();

  if (!volTerminis(llegeixConfigSync(espai.syncConfig), ini)) {
    const del = await prisma.terminiParlamentari.deleteMany({ where: { font: "AUTO", externalId: { startsWith: prefix }, data: { gte: ara } } });
    return -del.count;
  }

  const tramits =
    tramitsParsejats ??
    ini.tramits.map((t) => ({
      data: t.data?.toISOString().slice(0, 10) ?? null,
      descripcio: t.descripcio,
      publicacio: t.publicacio ? { text: t.publicacio } : null,
      termini: t.terminiFi
        ? { dies: t.terminiDies, habils: true, inici: t.terminiInici?.toISOString().slice(0, 10) ?? null, fi: t.terminiFi.toISOString().slice(0, 10), ultima: false, text: t.observacions ?? "" }
        : null,
    }));
  const terminis = terminisDeTramits({ numTram: ini.numTram, titol: ini.titol, tipologia: ini.tipologia }, tramits);
  const existents = await prisma.terminiParlamentari.findMany({ where: { externalId: { startsWith: prefix } }, select: { id: true, externalId: true, data: true, titol: true, tipus: true, descripcio: true } });
  const perExt = new Map(existents.map((e) => [e.externalId, e]));
  const seguidors = ini.seguidaPerId ? [ini.seguidaPerId] : [];
  let n = 0;
  for (const t of terminis) {
    const externalId = externalIdTermini(espaiId, ini.numTram, t.n);
    const e = perExt.get(externalId);
    if (e) {
      perExt.delete(externalId);
      if (e.data.getTime() !== t.data.getTime() || e.titol !== t.titol || e.tipus !== t.tipus || e.descripcio !== t.descripcio) {
        await prisma.terminiParlamentari.update({ where: { id: e.id }, data: { data: t.data, titol: t.titol, tipus: t.tipus, descripcio: t.descripcio } });
        n++;
      }
      continue;
    }
    if (t.data.getTime() < ara.getTime() - 30 * DIA) continue;
    await prisma.terminiParlamentari
      .create({
        data: { tipus: t.tipus, titol: t.titol, descripcio: t.descripcio, data: t.data, numTram: ini.numTram, font: "AUTO", externalId, seguidors },
      })
      .then(() => n++)
      .catch((err) => {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
      });
  }
  // Terminis que ja no surten a la tramitació (futurs): fora
  const sobrants = Array.from(perExt.values()).filter((e) => e.data >= ara).map((e) => e.id);
  if (sobrants.length) await prisma.terminiParlamentari.deleteMany({ where: { id: { in: sobrants } } });
  return n;
}

// ─── Fonts ────────────────────────────────────────────────────────────────────

/** Iniciatives pròpies o seguides obertes, les que fa més temps que no es consulten primer. */
async function pendentsTramits(espaiId: string, legislatura: string, limit: number, minAntiguitatMs: number) {
  return prisma.parlamentIniciativa.findMany({
    where: {
      espaiId,
      legislatura,
      OR: [{ propia: true }, { seguida: true }],
      AND: [
        { OR: [{ dataCloenda: null }, { dataCloenda: { gte: new Date(Date.now() - 14 * DIA) } }] },
        { OR: [{ tramitsAt: null }, { tramitsAt: { lt: new Date(Date.now() - minAntiguitatMs) } }] },
      ],
    },
    orderBy: [{ seguida: "desc" }, { tramitsAt: { sort: "asc", nulls: "first" } }],
    take: limit,
    select: { id: true, numTram: true },
  });
}

async function pendentsApi(espaiId: string, legislatura: string, limit: number) {
  const fa60 = new Date(Date.now() - 60 * DIA);
  const fa7 = new Date(Date.now() - 7 * DIA);
  return prisma.parlamentIniciativa.findMany({
    where: {
      espaiId,
      legislatura,
      OR: [
        { detallAt: null, OR: [{ propia: true }, { seguida: true }, { dataObertura: { gte: fa60 } }] },
        { detallAt: { lt: fa7 }, estat: { in: ["TRAMITACIO", "SENSE_DETALL"] }, OR: [{ propia: true }, { seguida: true }, { dataObertura: { gte: fa60 } }] },
      ],
    },
    orderBy: [{ seguida: "desc" }, { propia: "desc" }, { detallAt: { sort: "asc", nulls: "first" } }, { dataObertura: { sort: "desc", nulls: "last" } }],
    take: limit,
    select: { id: true, numTram: true, tramitsAt: true },
  });
}

export interface OpcionsSyncIniciatives extends OpcionsLlistat {
  maxApi: number;
  maxTramits: number;
  /** Antiguitat mínima de la darrera consulta de tràmits per tornar-los a demanar */
  tramitsCadaMs: number;
}

export async function executaIniciatives(ctx: ContextSync, o: OpcionsSyncIniciatives): Promise<ResultatSync> {
  const r = resultatBuit();
  const ce = await contextEspai(ctx.espaiId, ctx.legislatura);
  if (!ce.grups.length) ctx.log("Avís: l'espai no té composició importada; no es podran identificar els grups proponents");

  let escombrat: EstatEscombrat = { backfillOffset: 0, backfillComplet: false };
  try {
    escombrat = await sincronitzaLlistat(ctx, ce, r, o);
  } catch (e) {
    if (ctx.signal?.aborted) throw e;
    afegeixError(r, `Llistat: ${e instanceof Error ? e.message : String(e)}`);
  }

  let api = 0;
  const atura = () => !!ctx.limitAt && Date.now() >= ctx.limitAt;
  await perCadaConcurrent(await pendentsApi(ce.espaiId, ce.legislatura, o.maxApi), concurrenciaCanal("api"), async (ini) => {
    try {
      await enriqueixApi(ce, ini, ctx.signal);
      api++;
    } catch (e) {
      if (ctx.signal?.aborted) throw e;
      afegeixError(r, `${ini.numTram} (API): ${e instanceof Error ? e.message : String(e)}`);
    }
  }, atura);
  if (api) ctx.log(`Detall (API JSON): ${api} iniciatives`);

  let tramitsNous = 0;
  let terminis = 0;
  let consultades = 0;
  await perCadaConcurrent(await pendentsTramits(ce.espaiId, ce.legislatura, o.maxTramits, o.tramitsCadaMs), concurrenciaCanal("ext"), async (ini) => {
    try {
      const t = await actualitzaTramits(ce.espaiId, ini.id, { signal: ctx.signal });
      consultades++;
      tramitsNous += t.nous;
      terminis += Math.max(0, t.terminis);
      if (t.canviat) r.actualitzats++;
    } catch (e) {
      if (ctx.signal?.aborted) throw e;
      afegeixError(r, `${ini.numTram} (tràmits): ${e instanceof Error ? e.message : String(e)}`);
    }
  }, atura);
  if (consultades) ctx.log(`Tràmits: ${consultades} iniciatives consultades, ${tramitsNous} tràmits nous, ${terminis} terminis creats o actualitzats`);

  // Si s'ha canviat el grup propi a Composició, es recalcula «propia» a tot el radar
  const propis = Array.from(ce.grupsPropis);
  await prisma.$executeRaw`
    UPDATE "ParlamentIniciativa" SET "propia" = ("proponentsGrups" && ${propis}::text[]), "updatedAt" = NOW()
    WHERE "espaiId" = ${ce.espaiId} AND "legislatura" = ${ce.legislatura}
      AND "propia" IS DISTINCT FROM ("proponentsGrups" && ${propis}::text[])`;

  const [total, propies, seguides] = await Promise.all([
    prisma.parlamentIniciativa.count({ where: { espaiId: ce.espaiId, legislatura: ce.legislatura } }),
    prisma.parlamentIniciativa.count({ where: { espaiId: ce.espaiId, legislatura: ce.legislatura, propia: true } }),
    prisma.parlamentIniciativa.count({ where: { espaiId: ce.espaiId, legislatura: ce.legislatura, seguida: true } }),
  ]);
  r.detalls = {
    legislatura: ce.legislatura,
    total,
    propies,
    seguides,
    detallApi: api,
    tramitsConsultats: consultades,
    tramitsNous,
    terminis,
    backfillOffset: escombrat.backfillOffset,
    backfillComplet: escombrat.backfillComplet,
  };
  return r;
}

export const FONT_INICIATIVES: FontSync = {
  clau: "iniciatives",
  titol: "Iniciatives i tramitació",
  descripcio:
    "Totes les iniciatives de la legislatura (cercador d'expedients del SIAP), fitxa via l'API del Parlament i tràmits de les pròpies i seguides, amb terminis automàtics a l'agenda.",
  cadencia: "DIARIA",
  tempsMaxim: 45 * 60_000,
  executa: (ctx) =>
    executaIniciatives(ctx, {
      maxPaginesIncremental: 6,
      maxPaginesBackfill: 20,
      maxApi: 250,
      maxTramits: 80,
      tramitsCadaMs: 20 * 3_600_000,
    }),
};

export const FONT_INICIATIVES_ACTIVES: FontSync = {
  clau: "iniciatives-actives",
  titol: "Novetats i iniciatives seguides",
  descripcio: "Cada hora: iniciatives registrades en els darrers dies i tramitació de les pròpies i seguides obertes (terminis inclosos).",
  cadencia: "HORARIA",
  tempsMaxim: 15 * 60_000,
  executa: (ctx) =>
    executaIniciatives(ctx, {
      maxPaginesIncremental: 1,
      maxPaginesBackfill: 0,
      maxApi: 30,
      maxTramits: 12,
      tramitsCadaMs: 3 * 3_600_000,
    }),
};

export { ESTATS_INICIATIVA };
