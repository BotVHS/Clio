/**
 * Catàlegs i historial de composició del Parlament (API JSON `/api/siap/v1`) i
 * cercador d'adscripcions del SIAP. NOMÉS servidor.
 *
 *  - sincronitzaCatalegs(): 5 peticions (parlamentaris, entitats, càrrecs,
 *    composicions, tipus d'expedient) → taules globals ParlamentParlamentari,
 *    ParlamentEntitat, ParlamentCarrecSiap, ParlamentTipusExpedient i
 *    ParlamentAdscripcio (historial complet I–XV). Escriu només el que canvia.
 *  - aprenCodisSiap(): diccionari de codis opacs de situació/cloenda/procediment
 *    creuant l'API d'expedients amb la fitxa HTML de les iniciatives desades.
 *  - executaAdscripcions(): font «adscripcions» (motius d'alta i baixa i
 *    personal adscrit; APEX 300 pàg. 50, 100 files per crida).
 *  - historialPersona(): cronologia i personal de suport per a la fitxa del diputat.
 *
 * Totes les peticions passen per siapFetch (cua global de lib/parlament-siap.ts).
 * Analitzadors purs a lib/parlament-siap-api-core.ts.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { apexObreSessio, apexRegio, siapFetch, textResposta } from "./parlament-siap";
import {
  aprenCodis,
  catalegs,
  clauComposicio,
  cronologia,
  emparellaAdscripcio,
  esCarrecPersonal,
  indexResolucio,
  legislaturesPerEntitat,
  legislaturesPerPersona,
  parseAdscripcions,
  parseCarrecs,
  parseComposicions,
  parseEntitats,
  parseParlamentaris,
  parseTipusExpedients,
  urlApiSiap,
  type CatalegsApi,
  type ComposicioApi,
  type EsdevenimentCronologia,
  type PertinencaExistent,
  type RecursApiSiap,
  codiMesaComissio,
  membresOrganDesDeHistorial,
  type FilaPertinencaOrgan,
  type MembreOrganApi,
} from "./parlament-siap-api-core";
import { carrecDeText } from "./parlament-sessions-core";
import { afegeixError, resultatBuit, type ContextSync, type FontSync, type ResultatSync } from "./parlament-sync-tipus";

const json = (v: unknown): Prisma.InputJsonValue => v as Prisma.InputJsonValue;
const dia = (s: string | null | undefined): Date | null => (s ? new Date(`${s}T00:00:00.000Z`) : null);
const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString().slice(0, 10) : null);
const CHUNK = 1000;

async function descarregaApi(recurs: RecursApiSiap, signal?: AbortSignal): Promise<string> {
  const res = await siapFetch(urlApiSiap(recurs), { signal, headers: { Accept: "application/json" }, timeout: 180_000 });
  return textResposta(res);
}

export interface DadesApiSiap {
  cat: CatalegsApi;
  composicions: ComposicioApi[];
  detalls: Record<string, number>;
}

/** JSON amb les claus ordenades (el jsonb de Postgres no conserva l'ordre). */
export function estable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(estable).join(",")}]`;
  if (v && typeof v === "object" && !(v instanceof Date)) {
    return `{${Object.keys(v as Record<string, unknown>).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${estable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** Cert si tots els camps de `nou` coincideixen amb la fila desada. */
function igualsFila(nou: Record<string, unknown>, fila: Record<string, unknown>): boolean {
  return Object.keys(nou).every((k) => estable(nou[k]) === estable(fila[k]));
}

/** Desa un catàleg simple (clau primària `codi`/`tipologia`) escrivint només el que canvia. */
async function desaCataleg<T extends { raw: unknown }>(
  files: T[],
  existents: Map<string, Record<string, unknown>>,
  clau: (f: T) => string,
  dades: (f: T) => Record<string, unknown>,
  crea: (rows: Array<Record<string, unknown>>) => Promise<unknown>,
  actualitza: (k: string, d: Record<string, unknown>) => Promise<unknown>
): Promise<{ creats: number; actualitzats: number }> {
  let actualitzats = 0;
  const nous: Array<Record<string, unknown>> = [];
  for (const f of files) {
    const k = clau(f);
    const d = { ...dades(f), raw: json(f.raw) };
    const prev = existents.get(k);
    if (prev === undefined) nous.push(d);
    else if (!igualsFila(d, prev)) {
      await actualitza(k, d);
      actualitzats++;
    }
  }
  for (let i = 0; i < nous.length; i += CHUNK) await crea(nous.slice(i, i + CHUNK));
  return { creats: nous.length, actualitzats };
}

/**
 * Descarrega els catàlegs i les composicions i els desa (taules globals).
 * Retorna les dades analitzades per muntar la composició de la legislatura.
 */
export async function sincronitzaCatalegs(ctx: Pick<ContextSync, "signal" | "log">, r?: ResultatSync): Promise<DadesApiSiap> {
  const { signal, log } = ctx;
  log("API SIAP: parlamentaris, entitats, càrrecs i tipus d'expedient…");
  const parlamentaris = parseParlamentaris(await descarregaApi("parlamentaris", signal));
  const entitats = parseEntitats(await descarregaApi("entitats", signal));
  const carrecs = parseCarrecs(await descarregaApi("carrecs", signal));
  let tipus: ReturnType<typeof parseTipusExpedients> = [];
  try {
    tipus = parseTipusExpedients(await descarregaApi("tipus_expedients", signal));
  } catch (e) {
    if (signal?.aborted) throw e;
    if (r) afegeixError(r, `API SIAP (tipus_expedients): ${e instanceof Error ? e.message : String(e)}`);
  }
  log("API SIAP: composicions (historial complet)…");
  const composicions = parseComposicions(await descarregaApi("composicions", signal));
  if (parlamentaris.length < 100 || entitats.length < 50 || composicions.length < 1000) {
    throw new Error(`L'API del Parlament ha retornat dades incompletes (${parlamentaris.length} persones, ${entitats.length} entitats, ${composicions.length} composicions)`);
  }
  const cat = catalegs(parlamentaris, entitats, carrecs);
  const legPersona = legislaturesPerPersona(composicions, cat);
  const legEntitat = legislaturesPerEntitat(composicions);
  const detalls: Record<string, number> = {
    parlamentaris: parlamentaris.length,
    entitats: entitats.length,
    carrecs: carrecs.length,
    tipusExpedients: tipus.length,
    composicions: composicions.length,
  };

  // ── Catàlegs ──
  const personalPersona = new Map<string, boolean>();
  for (const c of composicions) {
    const p = esCarrecPersonal(c.carrecCodi, cat.carrecs.get(c.carrecCodi ?? "")?.descripcio);
    personalPersona.set(c.personaCodi, (personalPersona.get(c.personaCodi) ?? true) && p);
  }
  const exP = new Map((await prisma.parlamentParlamentari.findMany()).map((x) => [x.codi, x as Record<string, unknown>]));
  const rp = await desaCataleg(
    parlamentaris,
    exP,
    (f) => f.codi,
    (f) => ({
      codi: f.codi, nom: f.nom, cognoms: f.cognoms, nomComplet: f.nomComplet, clauNom: f.clauNom,
      legislatures: legPersona.get(f.codi)?.totes ?? [], legislaturesDiputat: legPersona.get(f.codi)?.diputat ?? [],
      personal: personalPersona.get(f.codi) ?? false,
    }),
    (rows) => prisma.parlamentParlamentari.createMany({ data: rows as Prisma.ParlamentParlamentariCreateManyInput[], skipDuplicates: true }),
    (k, d) => prisma.parlamentParlamentari.update({ where: { codi: k }, data: d as Prisma.ParlamentParlamentariUpdateInput })
  );
  const exE = new Map((await prisma.parlamentEntitat.findMany()).map((x) => [x.codi, x as Record<string, unknown>]));
  const re = await desaCataleg(
    entitats,
    exE,
    (f) => f.codi,
    (f) => ({ codi: f.codi, descripcio: f.descripcio, descCurta: f.descCurta, tipus: f.tipus, legislatures: legEntitat.get(f.codi) ?? [] }),
    (rows) => prisma.parlamentEntitat.createMany({ data: rows as Prisma.ParlamentEntitatCreateManyInput[], skipDuplicates: true }),
    (k, d) => prisma.parlamentEntitat.update({ where: { codi: k }, data: d as Prisma.ParlamentEntitatUpdateInput })
  );
  const exC = new Map((await prisma.parlamentCarrecSiap.findMany()).map((x) => [x.codi, x as Record<string, unknown>]));
  const rc = await desaCataleg(
    carrecs,
    exC,
    (f) => f.codi,
    (f) => ({ codi: f.codi, descripcio: f.descripcio, descCurta: f.descCurta }),
    (rows) => prisma.parlamentCarrecSiap.createMany({ data: rows as Prisma.ParlamentCarrecSiapCreateManyInput[], skipDuplicates: true }),
    (k, d) => prisma.parlamentCarrecSiap.update({ where: { codi: k }, data: d as Prisma.ParlamentCarrecSiapUpdateInput })
  );
  const exT = new Map((await prisma.parlamentTipusExpedient.findMany()).map((x) => [x.tipologia, x as Record<string, unknown>]));
  const rt = await desaCataleg(
    tipus,
    exT,
    (f) => f.tipologia,
    (f) => ({ tipologia: f.tipologia, textPredefinit: f.textPredefinit }),
    (rows) => prisma.parlamentTipusExpedient.createMany({ data: rows as Prisma.ParlamentTipusExpedientCreateManyInput[], skipDuplicates: true }),
    (k, d) => prisma.parlamentTipusExpedient.update({ where: { tipologia: k }, data: d as Prisma.ParlamentTipusExpedientUpdateInput })
  );
  detalls.catalegsCreats = rp.creats + re.creats + rc.creats + rt.creats;
  detalls.catalegsActualitzats = rp.actualitzats + re.actualitzats + rc.actualitzats + rt.actualitzats;

  // ── Historial de pertinences ──
  log("Historial de pertinences…");
  const h = await desaComposicions(composicions, cat);
  Object.assign(detalls, h);
  log(`API SIAP: ${parlamentaris.length} persones, ${entitats.length} entitats, ${composicions.length} pertinences (${h.pertinencesNoves} noves, ${h.pertinencesActualitzades} actualitzades)`);
  return { cat, composicions, detalls };
}

/**
 * Desa les composicions a ParlamentAdscripcio. Les files noves que ja hi eren
 * com a fila del cercador d'adscripcions (mateixa persona, entitat i data) es
 * converteixen (es conserven els motius).
 */
export async function desaComposicions(composicions: ComposicioApi[], cat: CatalegsApi): Promise<{ pertinencesNoves: number; pertinencesActualitzades: number; pertinencesFusionades: number }> {
  const existents = await prisma.parlamentAdscripcio.findMany({
    select: { clau: true, personaCodi: true, entitatCodi: true, dataAlta: true, dataBaixa: true, carrec: true, entitatNom: true, deApi: true },
  });
  const perClau = new Map(existents.map((e) => [e.clau, e]));
  const nomesCerca = new Map<string, string>();
  for (const e of existents) if (!e.deApi && e.personaCodi && e.entitatCodi) nomesCerca.set(`${e.personaCodi}|${e.entitatCodi}|${iso(e.dataAlta)}`, e.clau);

  let noves = 0;
  let actualitzades = 0;
  let fusionades = 0;
  const crear: Prisma.ParlamentAdscripcioCreateManyInput[] = [];
  for (const c of composicions) {
    const clau = clauComposicio(c);
    const e = cat.entitats.get(c.entitatCodi);
    const carrec = c.carrecCodi ? cat.carrecs.get(c.carrecCodi)?.descripcio ?? null : null;
    const persona = cat.parlamentaris.get(c.personaCodi);
    const base = {
      personaCodi: c.personaCodi,
      personaNom: persona?.nomComplet ?? null,
      entitatCodi: c.entitatCodi,
      entitatNom: e?.descripcio ?? null,
      entitatTipus: e?.tipus ?? null,
      carrecCodi: c.carrecCodi,
      carrec,
      legislatura: c.legislatura,
      dataAlta: dia(c.dataAlta),
      dataBaixa: dia(c.dataBaixa),
      personal: esCarrecPersonal(c.carrecCodi, carrec),
      deApi: true,
    };
    const prev = perClau.get(clau);
    if (prev) {
      if (iso(prev.dataBaixa) !== c.dataBaixa || prev.carrec !== carrec || prev.entitatNom !== base.entitatNom || !prev.deApi) {
        await prisma.parlamentAdscripcio.update({ where: { clau }, data: base });
        await prisma.$executeRaw`UPDATE "ParlamentAdscripcio" SET "raw" = COALESCE("raw", '{}'::jsonb) || jsonb_build_object('api', ${JSON.stringify(c.raw)}::jsonb) WHERE "clau" = ${clau}`;
        actualitzades++;
      }
      continue;
    }
    const cerca = nomesCerca.get(`${c.personaCodi}|${c.entitatCodi}|${c.dataAlta}`);
    if (cerca) {
      nomesCerca.delete(`${c.personaCodi}|${c.entitatCodi}|${c.dataAlta}`);
      await prisma.parlamentAdscripcio.update({ where: { clau: cerca }, data: { ...base, clau } });
      await prisma.$executeRaw`UPDATE "ParlamentAdscripcio" SET "raw" = COALESCE("raw", '{}'::jsonb) || jsonb_build_object('api', ${JSON.stringify(c.raw)}::jsonb) WHERE "clau" = ${clau}`;
      fusionades++;
      continue;
    }
    perClau.set(clau, { clau, personaCodi: c.personaCodi, entitatCodi: c.entitatCodi, dataAlta: base.dataAlta, dataBaixa: base.dataBaixa, carrec, entitatNom: base.entitatNom, deApi: true });
    crear.push({ ...base, clau, raw: json({ api: c.raw }) });
  }
  for (let i = 0; i < crear.length; i += CHUNK) {
    const r = await prisma.parlamentAdscripcio.createMany({ data: crear.slice(i, i + CHUNK), skipDuplicates: true });
    noves += r.count;
  }
  return { pertinencesNoves: noves, pertinencesActualitzades: actualitzades, pertinencesFusionades: fusionades };
}

// ─── Diccionari de codis (situació, cloenda, procediment) ────────────────────

/**
 * Aprèn el text dels codis opacs de l'API d'expedients a partir de les
 * iniciatives que tenen alhora el codi (API) i el text (fitxa HTML).
 */
export async function aprenCodisSiap(): Promise<number> {
  const [sit, clo] = await Promise.all([
    prisma.parlamentIniciativa.groupBy({ by: ["situacioCodi", "situacio"], where: { situacioCodi: { not: null }, situacio: { not: null } }, _count: { _all: true } }),
    prisma.parlamentIniciativa.groupBy({ by: ["cloendaCodi", "cloenda"], where: { cloendaCodi: { not: null }, cloenda: { not: null } }, _count: { _all: true } }),
  ]);
  const taules: Array<[string, Map<string, { text: string; mostres: number }>]> = [
    ["SITUACIO", aprenCodis(sit.map((s) => ({ codi: s.situacioCodi, text: s.situacio, n: s._count._all })))],
    ["CLOENDA", aprenCodis(clo.map((s) => ({ codi: s.cloendaCodi, text: s.cloenda, n: s._count._all })))],
  ];
  let n = 0;
  for (const [tipus, mapa] of taules) {
    for (const [codi, v] of Array.from(mapa)) {
      await prisma.parlamentCodiSiap.upsert({
        where: { tipus_codi: { tipus, codi } },
        create: { tipus, codi, text: v.text, mostres: v.mostres, raw: json({ font: "iniciatives", ...v }) },
        update: { text: v.text, mostres: v.mostres, raw: json({ font: "iniciatives", ...v }) },
      });
      n++;
    }
  }
  codisCache = null;
  return n;
}

let codisCache: { at: number; mapes: Record<string, Record<string, string>> } | null = null;

/** Diccionaris apresos { SITUACIO: {CP: "Cloenda política"}, CLOENDA: {...} } (memòria cau 10 min). */
export async function codisSiap(): Promise<Record<string, Record<string, string>>> {
  if (codisCache && Date.now() - codisCache.at < 10 * 60_000) return codisCache.mapes;
  const files = await prisma.parlamentCodiSiap.findMany({ select: { tipus: true, codi: true, text: true } }).catch(() => []);
  const mapes: Record<string, Record<string, string>> = {};
  for (const f of files) (mapes[f.tipus] ??= {})[f.codi] = f.text;
  codisCache = { at: Date.now(), mapes };
  return mapes;
}

// ─── Cercador d'adscripcions (APEX 300 pàg. 50) ──────────────────────────────

const LIMIT_ADSCRIPCIONS = 100;

/** Una pàgina del cercador d'adscripcions (sessió nova per pàgina). */
export async function cercaAdscripcions(o: { legislatura: string; offset: number; signal?: AbortSignal }): Promise<ReturnType<typeof parseAdscripcions>> {
  const limit = String(LIMIT_ADSCRIPCIONS);
  const qs = new URLSearchParams({
    p50_legislatura: o.legislatura,
    p50_cerca_executada: "S",
    p50_page_limit: limit,
    p50_page_offset: String(o.offset),
    p50_ordenacio: "DATA_ALTA_DESC",
    clear: "RR,50",
  });
  const s = await apexObreSessio("consulta-d-adscripcions", qs.toString(), o.signal);
  const html = await apexRegio(
    s,
    "resultats_cerca",
    {
      P50_CERCA_EXECUTADA: "S",
      P50_LEGISLATURA: o.legislatura,
      P50_PAGE_LIMIT: limit,
      P50_PAGE_OFFSET: String(o.offset),
      P50_ORDENACIO: "DATA_ALTA_DESC",
    },
    o.signal
  );
  return parseAdscripcions(html);
}

/** Pàgines per execució: diàriament les més recents; un cop per setmana (o si no n'hi ha cap), totes. */
const PAGINES_DIARIES = 3;
const PAGINES_MAX = 80;

export async function executaAdscripcions(ctx: ContextSync, opts: { totes?: boolean } = {}): Promise<ResultatSync> {
  const r = resultatBuit();
  const { signal, log, legislatura } = ctx;
  const ambApi = await prisma.parlamentAdscripcio.count({ where: { deApi: true, legislatura: Number(legislatura) } });
  if (!ambApi) throw new Error("Encara no hi ha l'historial de composició: executa primer la font «Composició»");
  const [entitats, carrecs] = await Promise.all([
    prisma.parlamentEntitat.findMany({ select: { codi: true, descripcio: true, legislatures: true, tipus: true } }),
    prisma.parlamentCarrecSiap.findMany({ select: { codi: true, descripcio: true } }),
  ]);
  const idx = indexResolucio(entitats, carrecs, new Map(entitats.map((e) => [e.codi, e.legislatures])));
  const tipusEntitat = new Map(entitats.map((e) => [e.codi, e]));
  const ambCerca = await prisma.parlamentAdscripcio.count({ where: { deCerca: true, legislatura: Number(legislatura) } });
  const totes = opts.totes || !ambCerca || new Date().getUTCDay() === 0;
  const maxPagines = totes ? PAGINES_MAX : PAGINES_DIARIES;

  const existents = await prisma.parlamentAdscripcio.findMany({
    where: { OR: [{ legislatura: Number(legislatura) }, { deCerca: true }] },
    select: { clau: true, personaCodi: true, entitatCodi: true, carrecCodi: true, dataAlta: true, dataBaixa: true, motiuAlta: true, motiuBaixa: true, deCerca: true },
  });
  const aPert = (e: (typeof existents)[number]): PertinencaExistent => ({ ...e, dataAlta: iso(e.dataAlta), dataBaixa: iso(e.dataBaixa) });
  const perPersona = new Map<string, PertinencaExistent[]>();
  const perClau = new Map<string, PertinencaExistent>();
  for (const e of existents.map(aPert)) {
    perClau.set(e.clau, e);
    if (!e.personaCodi) continue;
    const l = perPersona.get(e.personaCodi) ?? [];
    l.push(e);
    perPersona.set(e.personaCodi, l);
  }

  let llegides = 0;
  let personal = 0;
  let pagines = 0;
  for (let p = 0; p < maxPagines; p++) {
    if (signal?.aborted) throw new Error("Sincronització cancel·lada");
    let files: ReturnType<typeof parseAdscripcions>;
    try {
      files = await cercaAdscripcions({ legislatura, offset: p * LIMIT_ADSCRIPCIONS, signal });
    } catch (e) {
      if (signal?.aborted) throw e;
      afegeixError(r, `Adscripcions (pàgina ${p + 1}): ${e instanceof Error ? e.message : String(e)}`);
      break;
    }
    pagines++;
    if (p % 10 === 0) log(`Adscripcions: pàgina ${p + 1}…`);
    for (const a of files) {
      llegides++;
      const acc = emparellaAdscripcio(a, idx, perPersona, perClau);
      if (acc.tipus === "ACTUALITZA") {
        if (!acc.canvia) continue;
        await prisma.parlamentAdscripcio.update({
          where: { clau: acc.clau },
          data: { motiuAlta: acc.motiuAlta, motiuBaixa: acc.motiuBaixa, dataBaixa: dia(acc.dataBaixa), deCerca: true, ...(a.tractament && { tractament: a.tractament }) },
        });
        await prisma.$executeRaw`UPDATE "ParlamentAdscripcio" SET "raw" = COALESCE("raw", '{}'::jsonb) || jsonb_build_object('cerca', ${JSON.stringify(a.raw)}::jsonb) WHERE "clau" = ${acc.clau}`;
        const prev = perClau.get(acc.clau);
        if (prev) Object.assign(prev, { motiuAlta: acc.motiuAlta, motiuBaixa: acc.motiuBaixa, dataBaixa: acc.dataBaixa, deCerca: true });
        r.actualitzats++;
      } else {
        const ent = acc.entitatCodi ? tipusEntitat.get(acc.entitatCodi) : null;
        await prisma.parlamentAdscripcio.create({
          data: {
            clau: acc.clau,
            personaCodi: a.personaCodi,
            personaNom: a.personaNom,
            tractament: a.tractament,
            entitatCodi: acc.entitatCodi,
            entitatNom: ent?.descripcio ?? a.entitatNom,
            entitatTipus: ent?.tipus ?? null,
            carrecCodi: acc.carrecCodi,
            carrec: a.carrec ?? a.carrecCalculat,
            legislatura: a.legislaturaAlta ?? Number(legislatura),
            dataAlta: dia(a.dataAlta),
            dataBaixa: dia(a.dataBaixa),
            motiuAlta: a.motiuAlta,
            motiuBaixa: a.motiuBaixa,
            personal: acc.personal,
            deCerca: true,
            raw: json({ cerca: a.raw }),
          },
        });
        perClau.set(acc.clau, { clau: acc.clau, personaCodi: a.personaCodi, entitatCodi: acc.entitatCodi, carrecCodi: acc.carrecCodi, dataAlta: a.dataAlta, dataBaixa: a.dataBaixa, motiuAlta: a.motiuAlta, motiuBaixa: a.motiuBaixa, deCerca: true });
        if (acc.personal) personal++;
        r.creats++;
      }
    }
    if (files.length < LIMIT_ADSCRIPCIONS) break;
  }
  r.detalls = { pagines, files: llegides, completa: totes, personalNou: personal };
  log(`Adscripcions: ${llegides} files en ${pagines} pàgines (${r.creats} noves, ${r.actualitzats} amb motius actualitzats)`);
  return r;
}

export const FONT_ADSCRIPCIONS: FontSync = {
  clau: "adscripcions",
  titol: "Adscripcions (motius i personal)",
  descripcio: "Cercador d'adscripcions del SIAP: motius d'alta i baixa de cada pertinença (nomenament, substitució…) i personal adscrit als òrgans. Diàriament les més recents; els diumenges, totes.",
  cadencia: "DIARIA",
  tempsMaxim: 20 * 60_000,
  executa: (ctx) => executaAdscripcions(ctx),
};

// ─── Lectura: historial d'una persona ────────────────────────────────────────

export interface PersonalSuportDTO {
  entitatCodi: string | null;
  entitat: string;
  persones: Array<{ nom: string; carrec: string | null; desde: string | null }>;
}

export interface HistorialPersonaDTO {
  codi: string;
  persona: { nomComplet: string; legislatures: number[]; legislaturesDiputat: number[] } | null;
  cronologia: EsdevenimentCronologia[];
  /** Pertinences vigents (no de circumscripció) */
  vigents: Array<{ entitatCodi: string | null; entitat: string; entitatTipus: string | null; carrec: string | null; desde: string | null; motiu: string | null }>;
  personal: PersonalSuportDTO[];
  /** Hi ha motius del cercador d'adscripcions */
  ambMotius: boolean;
}

const TIPUS_AMB_PERSONAL = new Set(["GP", "COM", "MEP", "JUP", "DIP"]);

/** Cronologia de pertinences d'una persona i personal de suport dels òrgans on té un càrrec vigent. */
export async function historialPersona(codi: string, opts: { legislatura?: number | null } = {}): Promise<HistorialPersonaDTO> {
  const [persona, files] = await Promise.all([
    prisma.parlamentParlamentari.findUnique({ where: { codi }, select: { nomComplet: true, legislatures: true, legislaturesDiputat: true } }),
    prisma.parlamentAdscripcio.findMany({
      where: { personaCodi: codi, ...(opts.legislatura ? { legislatura: opts.legislatura } : {}) },
      orderBy: { dataAlta: "desc" },
      take: 500,
    }),
  ]);
  const crono = cronologia(
    files.map((f) => ({
      entitatCodi: f.entitatCodi, entitatNom: f.entitatNom, entitatTipus: f.entitatTipus, carrec: f.carrec, legislatura: f.legislatura,
      dataAlta: iso(f.dataAlta), dataBaixa: iso(f.dataBaixa), motiuAlta: f.motiuAlta, motiuBaixa: f.motiuBaixa,
    }))
  );
  const vigents = files
    .filter((f) => !f.dataBaixa && f.entitatTipus !== "CIR")
    .map((f) => ({ entitatCodi: f.entitatCodi, entitat: f.entitatNom ?? "Òrgan", entitatTipus: f.entitatTipus, carrec: f.carrec, desde: iso(f.dataAlta), motiu: f.motiuAlta }));
  // Personal adscrit als òrgans (grup, comissions, Mesa…) on la persona té una pertinença vigent
  const organs = Array.from(new Set(vigents.filter((v) => v.entitatCodi && TIPUS_AMB_PERSONAL.has(v.entitatTipus ?? "")).map((v) => v.entitatCodi as string)));
  const staff = organs.length
    ? await prisma.parlamentAdscripcio.findMany({
        where: { entitatCodi: { in: organs }, personal: true, dataBaixa: null },
        orderBy: [{ entitatNom: "asc" }, { personaNom: "asc" }],
        select: { entitatCodi: true, entitatNom: true, personaNom: true, carrec: true, dataAlta: true },
        take: 200,
      })
    : [];
  const perOrgan = new Map<string, PersonalSuportDTO>();
  for (const s of staff) {
    const k = s.entitatCodi ?? "";
    const g = perOrgan.get(k) ?? { entitatCodi: s.entitatCodi, entitat: s.entitatNom ?? "Òrgan", persones: [] };
    if (!g.persones.some((p) => p.nom === s.personaNom && p.carrec === s.carrec)) g.persones.push({ nom: s.personaNom ?? "—", carrec: s.carrec, desde: iso(s.dataAlta) });
    perOrgan.set(k, g);
  }
  return {
    codi,
    persona,
    cronologia: crono,
    vigents,
    personal: Array.from(perOrgan.values()),
    ambMotius: files.some((f) => f.motiuAlta || f.motiuBaixa),
  };
}

/** Noms (catàleg històric) de persones per codi: resol proponents de qualsevol legislatura. */
export async function nomsPersones(codis: string[]): Promise<Map<string, string>> {
  if (!codis.length) return new Map();
  const files = await prisma.parlamentParlamentari.findMany({ where: { codi: { in: codis } }, select: { codi: true, nomComplet: true } }).catch(() => []);
  return new Map(files.map((f) => [f.codi, f.nomComplet]));
}

/** Persones del catàleg (diputats de qualsevol legislatura) que apareixen pel nom en un text de proponents. */
export async function personesDeText(text: string | null | undefined): Promise<Array<{ codi: string; nomComplet: string }>> {
  const t = text ?? "";
  const noms = Array.from(t.matchAll(/([^,;()]+?)\s*\(([^()]+)\)/g)).map((m) => m[1].trim()).filter((n) => n.length > 4);
  if (!noms.length) return [];
  const { clauNom } = await import("./parlament-siap-api-core");
  const claus = Array.from(new Set(noms.map(clauNom)));
  const files = await prisma.parlamentParlamentari
    .findMany({ where: { clauNom: { in: claus }, personal: false }, select: { codi: true, nomComplet: true, clauNom: true } })
    .catch(() => []);
  return claus.map((k) => files.find((f) => f.clauNom === k)).filter((f): f is (typeof files)[number] => !!f).map(({ codi, nomComplet }) => ({ codi, nomComplet }));
}

// ─── Composició dels òrgans des de l'historial (ParlamentOrganMembre) ────────

/** Text de càrrec de l'API → càrrec d'òrgan (els «Diputat/da» del Ple són membres). */
export function carrecOrgan(text: string): ReturnType<typeof carrecDeText> {
  return /^diputad[ao]$|^diputat$/i.test(text.trim()) ? "MEMBRE" : carrecDeText(text);
}

/**
 * Omple la composició (ParlamentOrganMembre) dels òrgans indicats a partir de
 * l'historial de pertinences de l'API (dates reals d'alta i baixa, Mesa de la
 * comissió inclosa). Retorna els codis d'òrgan coberts (amb almenys un membre);
 * la resta s'han de llegir de la pàgina HTML.
 */
export async function composicioOrgansDesDeApi(
  espaiId: string,
  legislatura: string,
  organs: Array<{ id: string; codi: string; nom: string; raw?: unknown }>,
  ara = new Date()
): Promise<{ coberts: Set<string>; membres: number }> {
  const leg = Number(legislatura);
  const coberts = new Set<string>();
  if (!organs.length) return { coberts, membres: 0 };
  const entitats = await prisma.parlamentEntitat.findMany({ where: { legislatures: { has: leg } }, select: { codi: true, descripcio: true, tipus: true } });
  if (!entitats.length) return { coberts, membres: 0 };
  const mesaDe = new Map<string, string>();
  for (const o of organs) {
    const e = entitats.find((x) => x.codi === o.codi);
    if (e?.tipus === "COM") {
      const m = codiMesaComissio(e.descripcio, entitats);
      if (m) mesaDe.set(o.codi, m);
    }
  }
  const codis = [...organs.map((o) => o.codi), ...Array.from(mesaDe.values())];
  const files = await prisma.parlamentAdscripcio.findMany({
    where: { legislatura: leg, entitatCodi: { in: codis }, deApi: true },
    select: { clau: true, personaCodi: true, personaNom: true, entitatCodi: true, carrec: true, dataAlta: true, dataBaixa: true, motiuAlta: true, motiuBaixa: true, personal: true, raw: true },
  });
  const perEntitat = new Map<string, typeof files>();
  for (const f of files) {
    const l = perEntitat.get(f.entitatCodi ?? "") ?? [];
    l.push(f);
    perEntitat.set(f.entitatCodi ?? "", l);
  }
  // Grup actual de cada diputat (per a grupNom)
  const diputats = await prisma.parlamentDiputat.findMany({ where: { espaiId, legislatura }, select: { codi: true, grup: { select: { sigles: true, nom: true } } } });
  const grupDe = new Map(diputats.map((d) => [d.codi, d.grup ? d.grup.sigles ?? d.grup.nom : null]));
  const aFila = (f: (typeof files)[number]): FilaPertinencaOrgan => ({ ...f, dataAlta: iso(f.dataAlta), dataBaixa: iso(f.dataBaixa) });
  const rawPerClau = new Map(files.map((f) => [f.clau, f.raw]));

  let total = 0;
  for (const o of organs) {
    const propis = (perEntitat.get(o.codi) ?? []).map(aFila);
    const mesa = mesaDe.has(o.codi) ? (perEntitat.get(mesaDe.get(o.codi)!) ?? []).map(aFila) : [];
    const membres = membresOrganDesDeHistorial(propis, mesa);
    if (!membres.length) continue;
    // Un registre per (persona, càrrec): si dos textos donen el mateix càrrec, guanya el vigent o el més recent
    const perEnum = new Map<string, MembreOrganApi & { carrec: ReturnType<typeof carrecOrgan> }>();
    for (const m of membres) {
      const carrec = carrecOrgan(m.carrecText);
      const k = `${m.codi}|${carrec}`;
      const prev = perEnum.get(k);
      if (prev && (prev.fins === null || (m.fins !== null && (prev.desde ?? "") >= (m.desde ?? "")))) continue;
      perEnum.set(k, { ...m, carrec });
    }
    const existents = await prisma.parlamentOrganMembre.findMany({ where: { organId: o.id }, select: { id: true, diputatCodi: true, carrec: true, raw: true, actiu: true, fins: true } });
    const exPer = new Map(existents.map((e) => [`${e.diputatCodi}|${e.carrec}`, e]));
    for (const [k, m] of Array.from(perEnum)) {
      const prev = exPer.get(k);
      const prevRaw = prev?.raw && typeof prev.raw === "object" && !Array.isArray(prev.raw) ? (prev.raw as Record<string, unknown>) : {};
      const raw = json({ ...prevRaw, api: m.claus.map((c) => ({ clau: c, ...(rawPerClau.get(c) as Record<string, unknown> | null ?? {}) })) });
      const dades = {
        nom: m.nom,
        grupNom: grupDe.get(m.codi) ?? null,
        carrecText: m.carrecText,
        desde: m.desde ? new Date(`${m.desde}T00:00:00.000Z`) : null,
        fins: m.fins ? new Date(`${m.fins}T00:00:00.000Z`) : null,
        actiu: !m.fins,
        raw,
      };
      await prisma.parlamentOrganMembre.upsert({
        where: { organId_diputatCodi_carrec: { organId: o.id, diputatCodi: m.codi, carrec: m.carrec } },
        create: { organId: o.id, diputatCodi: m.codi, carrec: m.carrec, ...dades },
        update: dades,
      });
    }
    // Els que l'API ja no dona (llegits abans de l'HTML) es tanquen
    const sobrers = existents.filter((e) => e.actiu && !perEnum.has(`${e.diputatCodi}|${e.carrec}`)).map((e) => e.id);
    if (sobrers.length) await prisma.parlamentOrganMembre.updateMany({ where: { id: { in: sobrers } }, data: { actiu: false, fins: ara } });
    coberts.add(o.codi);
    total += perEnum.size;
  }
  return { coberts, membres: total };
}
