/**
 * Sincronització de dades públiques de les institucions (diputacions, AMB,
 * consells comarcals). Cada dataset:
 *  - és incremental per defecte (Socrata: `:updated_at` > cursor; HTML: primeres
 *    pàgines) i admet «càrrega completa» (tot l'històric disponible);
 *  - desa el registre original (`raw`) quan la font és estructurada;
 *  - actualitza la salut de la font (InstitucioFontEstat) i escriu un
 *    DiputacioSyncLog amb el detall i l'error si n'hi ha.
 *
 * El criden el cron (instrumentation-node.ts, via lib/diputacions/tasques.ts),
 * l'API de sincronització i la pàgina /institucions/configuracio.
 */

import { prisma } from "@/lib/prisma";
import type { Diputacio, Prisma } from "@prisma/client";
import { DATASETS, comptaSocrata, paginesSocrata, soqlData, soqlText, urlDataset, num, int, type ConsultaSocrata } from "./socrata";
import {
  esPscpImportable, mapejaPscp, mapejaRpc, mapejaRaisc, mapejaConveni, mapejaPressupost, SITUACIONS_RPC,
  type LicitacioMapejada,
} from "./mapeig";
import { scrapeRetribucionsUrl } from "./retribucions-scraper";
import { scrapeActes, extractActaText } from "./actes-scraper";
import { fetchAgendaBarcelona } from "./agenda-barcelona";
import { fontsHtml } from "./cataleg";
import { logger } from "@/lib/logger";

export const SYNC_DATASETS = [
  "LICITACIONS", "MENORS", "SUBVENCIONS", "CONVENIS", "PRESSUPOSTOS", "LIQUIDACIO", "DEUTE", "RETRIBUCIONS", "ACTES", "AGENDA",
] as const;
export type SyncDataset = (typeof SYNC_DATASETS)[number];

export const DATASET_INFO: Record<SyncDataset, { label: string; font: string; url?: string }> = {
  LICITACIONS: { label: "Licitacions i adjudicacions (PSCP)", font: "Socrata ybgg-dgi6", url: urlDataset(DATASETS.PSCP) },
  MENORS: { label: "Contractes menors, modificacions i pròrrogues (RPC)", font: "Socrata hb6v-jcbf", url: urlDataset(DATASETS.RPC) },
  SUBVENCIONS: { label: "Subvencions concedides (RAISC)", font: "Socrata s9xt-n979", url: urlDataset(DATASETS.RAISC) },
  CONVENIS: { label: "Convenis (Registre de convenis)", font: "Socrata exh2-diuf", url: urlDataset(DATASETS.CONVENIS) },
  PRESSUPOSTOS: { label: "Pressupost aprovat", font: "Socrata 4g9s-gzp6", url: urlDataset(DATASETS.PRESSUPOST) },
  LIQUIDACIO: { label: "Liquidació del pressupost", font: "Socrata 8squ-bk4r", url: urlDataset(DATASETS.LIQUIDACIO) },
  DEUTE: { label: "Endeutament", font: "Socrata c9ag-cye6", url: urlDataset(DATASETS.DEUTE) },
  RETRIBUCIONS: { label: "Retribucions de càrrecs", font: "Portal de transparència (HTML)" },
  ACTES: { label: "Actes i ordres del dia", font: "Seu electrònica (HTML + PDF)" },
  AGENDA: { label: "Agenda de càrrecs electes", font: "do.diba.cat (només Barcelona)" },
};

export interface SyncResult {
  dataset: SyncDataset;
  status: "OK" | "ERROR" | "OMES";
  itemsCreats: number;
  itemsActualitzats: number;
  error?: string;
  detall?: Record<string, unknown>;
}

export interface OpcionsSync {
  /** Càrrega completa (tot l'històric) en lloc d'incremental */
  complet?: boolean;
  /** Màxim de PDFs d'actes a descarregar en aquesta execució */
  maxPdfs?: number;
  /** Progrés textual (per a la tasca de fons) */
  onProgres?: (missatge: string) => void;
  /** Cancel·lació cooperativa */
  cancel?: () => boolean;
}

const MARGE_INCREMENTAL_MS = 2 * 86400_000;

function senseUrlsJson(r: Record<string, unknown>): Prisma.InputJsonValue {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) if (!k.startsWith("url_json")) out[k] = v;
  return out as Prisma.InputJsonValue;
}

// ─── Bastida comuna ──────────────────────────────────────────────────────────

async function executa(
  dip: Diputacio,
  dataset: SyncDataset,
  opts: OpcionsSync,
  fn: (ctx: { cursor: Date | null; complet: boolean }) => Promise<Omit<SyncResult, "dataset" | "status"> & { status?: SyncResult["status"]; registres?: number }>
): Promise<SyncResult> {
  const startedAt = new Date();
  const estat = await prisma.institucioFontEstat.findUnique({ where: { diputacioId_dataset: { diputacioId: dip.id, dataset } } });
  const complet = !!opts.complet || !estat?.backfillComplet;
  const cursor = !complet && estat?.cursor ? new Date(estat.cursor) : null;
  let result: SyncResult;
  let registres: number | undefined;
  try {
    opts.onProgres?.(`${dip.nom}: ${DATASET_INFO[dataset].label}${complet ? " (càrrega completa)" : ""}`);
    const r = await fn({ cursor: cursor && !Number.isNaN(cursor.getTime()) ? cursor : null, complet });
    registres = r.registres;
    result = { dataset, status: r.status ?? "OK", itemsCreats: r.itemsCreats, itemsActualitzats: r.itemsActualitzats, error: r.error, detall: r.detall };
  } catch (err) {
    result = { dataset, status: "ERROR", itemsCreats: 0, itemsActualitzats: 0, error: err instanceof Error ? err.message.slice(0, 1000) : String(err) };
    logger.warn({ dip: dip.slug, dataset, err: result.error }, "[institucions-sync] error");
  }
  if (result.status !== "OMES") {
    await prisma.diputacioSyncLog.create({
      data: {
        diputacioId: dip.id, dataset, status: result.status, itemsCreats: result.itemsCreats, itemsActualitzats: result.itemsActualitzats,
        error: result.error, mode: complet ? "COMPLET" : "INCREMENTAL", detall: (result.detall ?? undefined) as Prisma.InputJsonValue | undefined,
        startedAt, finishedAt: new Date(),
      },
    });
  }
  const ok = result.status === "OK";
  await prisma.institucioFontEstat.upsert({
    where: { diputacioId_dataset: { diputacioId: dip.id, dataset } },
    create: {
      diputacioId: dip.id, dataset, ultimIntent: startedAt,
      ultimOk: ok ? new Date() : null, ultimError: ok ? null : result.error ?? null, errorsConsecutius: ok ? 0 : 1,
      cursor: ok ? new Date(startedAt.getTime() - MARGE_INCREMENTAL_MS).toISOString() : null,
      backfillComplet: ok && complet, registres: registres ?? 0,
    },
    update: {
      ultimIntent: startedAt,
      ...(ok
        ? { ultimOk: new Date(), ultimError: result.status === "OMES" ? result.error ?? null : null, errorsConsecutius: 0, cursor: new Date(startedAt.getTime() - MARGE_INCREMENTAL_MS).toISOString(), ...(complet ? { backfillComplet: true } : {}) }
        : { ultimError: result.error ?? null, errorsConsecutius: { increment: 1 } }),
      ...(registres !== undefined ? { registres } : {}),
    },
  });
  return result;
}

function ambCursor(where: string, cursor: Date | null): string {
  return cursor ? `(${where}) AND :updated_at > ${soqlData(cursor)}` : where;
}

// ─── Contractació ────────────────────────────────────────────────────────────

async function desaLicitacions(dip: Diputacio, files: LicitacioMapejada[]): Promise<{ creats: number; actualitzats: number }> {
  if (!files.length) return { creats: 0, actualitzats: 0 };
  const unics = new Map(files.map((f) => [f.externalId, f]));
  const ids = Array.from(unics.keys());
  const existents = await prisma.diputacioLicitacio.findMany({ where: { diputacioId: dip.id, externalId: { in: ids } }, select: { id: true, externalId: true } });
  const perExt = new Map(existents.map((e) => [e.externalId!, e.id]));
  const ara = new Date();
  const dades = (f: LicitacioMapejada) => ({
    expedient: f.expedient, objecte: f.objecte, organ: f.organ, adjudicatari: f.adjudicatari, nifAdjudicatari: f.nifAdjudicatari,
    importAdjudicacio: f.importAdjudicacio, importSenseIva: f.importSenseIva, pressupostLicitacio: f.pressupostLicitacio, valorEstimat: f.valorEstimat,
    ofertesRebudes: f.ofertesRebudes, tipusContracte: f.tipusContracte, procediment: f.procediment, codiCpv: f.codiCpv, lot: f.lot,
    dataPublicacio: f.dataPublicacio, dataAdjudicacio: f.dataAdjudicacio, dataFormalitzacio: f.dataFormalitzacio, durada: f.durada,
    estat: f.estat, url: f.url, font: f.font, raw: senseUrlsJson(f.raw), syncedAt: ara,
  });
  const nous = Array.from(unics.values()).filter((f) => !perExt.has(f.externalId));
  if (nous.length) {
    await prisma.diputacioLicitacio.createMany({ data: nous.map((f) => ({ diputacioId: dip.id, externalId: f.externalId, ...dades(f) })), skipDuplicates: true });
  }
  const upd = Array.from(unics.values()).filter((f) => perExt.has(f.externalId));
  for (let i = 0; i < upd.length; i += 200) {
    await prisma.$transaction(upd.slice(i, i + 200).map((f) => prisma.diputacioLicitacio.update({ where: { id: perExt.get(f.externalId)! }, data: { ...dades(f), indexatAt: null } })));
  }
  return { creats: nous.length, actualitzats: upd.length };
}

async function recorre<T extends Record<string, unknown>>(
  dataset: string,
  c: ConsultaSocrata,
  opts: OpcionsSync,
  perPagina: (rows: T[]) => Promise<{ creats: number; actualitzats: number }>
): Promise<{ creats: number; actualitzats: number; pagines: number; files: number }> {
  let creats = 0, actualitzats = 0, pagines = 0, files = 0;
  for await (const rows of paginesSocrata<T>(dataset, { ...c, pageSize: 1000, maxPages: 1000 })) {
    if (opts.cancel?.()) throw new Error("Cancel·lat");
    const r = await perPagina(rows);
    creats += r.creats;
    actualitzats += r.actualitzats;
    pagines++;
    files += rows.length;
    if (pagines % 5 === 0) opts.onProgres?.(`${dataset}: ${files.toLocaleString("ca-ES")} registres llegits`);
  }
  return { creats, actualitzats, pagines, files };
}

export function syncLicitacions(dip: Diputacio, opts: OpcionsSync = {}) {
  return executa(dip, "LICITACIONS", opts, async ({ cursor }) => {
    if (!dip.codiEns) throw new Error("Institució sense codiEns");
    const inici = new Date();
    const r = await recorre(DATASETS.PSCP, { where: ambCursor(`codi_ine10 = ${soqlText(dip.codiEns)}`, cursor) }, opts, (rows) =>
      desaLicitacions(dip, rows.filter(esPscpImportable).flatMap(mapejaPscp))
    );
    // Càrrega completa: el que ja no és a la font (o ha canviat d'identificador) s'elimina
    const eliminats = cursor ? 0 : (await prisma.diputacioLicitacio.deleteMany({ where: { diputacioId: dip.id, font: "PSCP", syncedAt: { lt: inici } } })).count;
    const registres = await prisma.diputacioLicitacio.count({ where: { diputacioId: dip.id, font: "PSCP" } });
    return { itemsCreats: r.creats, itemsActualitzats: r.actualitzats, registres, detall: { pagines: r.pagines, llegits: r.files, incremental: !!cursor, eliminats } };
  });
}

export function syncMenors(dip: Diputacio, opts: OpcionsSync = {}) {
  return executa(dip, "MENORS", opts, async ({ cursor }) => {
    if (!dip.codiEns) throw new Error("Institució sense codiEns");
    const situacions = SITUACIONS_RPC.map(soqlText).join(", ");
    const inici = new Date();
    const r = await recorre(
      DATASETS.RPC,
      { where: ambCursor(`id_agrupacio_organisme = ${soqlText(dip.codiEns)} AND situaci_contractual in (${situacions})`, cursor) },
      opts,
      (rows) => desaLicitacions(dip, rows.map(mapejaRpc))
    );
    const eliminats = cursor ? 0 : (await prisma.diputacioLicitacio.deleteMany({ where: { diputacioId: dip.id, font: "RPC", syncedAt: { lt: inici } } })).count;
    const registres = await prisma.diputacioLicitacio.count({ where: { diputacioId: dip.id, font: "RPC" } });
    return { itemsCreats: r.creats, itemsActualitzats: r.actualitzats, registres, detall: { pagines: r.pagines, llegits: r.files, incremental: !!cursor, eliminats } };
  });
}

// ─── Subvencions ─────────────────────────────────────────────────────────────

export function syncSubvencions(dip: Diputacio, opts: OpcionsSync = {}) {
  return executa(dip, "SUBVENCIONS", opts, async ({ cursor }) => {
    const nom = dip.nomRaisc || dip.nom;
    // Igualtat simple (indexada): un OR entre dos camps fa expirar la consulta sobre 21 M de files.
    // L'entitat d'adscripció inclou la institució i els seus organismes dependents.
    let camp = "departament_o_entitat_local_d_adscripci_";
    if (!cursor) {
      const n = await comptaSocrata(DATASETS.RAISC, `${camp} = ${soqlText(nom)}`);
      if (n === 0) camp = "entitat_oo_aa_o_departament_1";
    }
    const where = `${camp} = ${soqlText(nom)}`;
    const r = await recorre(DATASETS.RAISC, { where: ambCursor(where, cursor) }, opts, async (rows) => {
      const files = rows.map(mapejaRaisc).filter((f) => f.externalId);
      const unics = new Map(files.map((f) => [f.externalId, f]));
      const existents = await prisma.diputacioSubvencio.findMany({ where: { diputacioId: dip.id, externalId: { in: Array.from(unics.keys()) } }, select: { id: true, externalId: true } });
      const perExt = new Map(existents.map((e) => [e.externalId, e.id]));
      const dades = (f: (typeof files)[number]) => {
        const { externalId: _e, raw, ...rest } = f;
        return { ...rest, raw: raw as Prisma.InputJsonValue, syncedAt: new Date() };
      };
      const nous = Array.from(unics.values()).filter((f) => !perExt.has(f.externalId));
      if (nous.length) await prisma.diputacioSubvencio.createMany({ data: nous.map((f) => ({ diputacioId: dip.id, externalId: f.externalId, ...dades(f) })), skipDuplicates: true });
      const upd = Array.from(unics.values()).filter((f) => perExt.has(f.externalId));
      for (let i = 0; i < upd.length; i += 200) {
        await prisma.$transaction(upd.slice(i, i + 200).map((f) => prisma.diputacioSubvencio.update({ where: { id: perExt.get(f.externalId)! }, data: { ...dades(f), indexatAt: null } })));
      }
      return { creats: nous.length, actualitzats: upd.length };
    });
    const registres = await prisma.diputacioSubvencio.count({ where: { diputacioId: dip.id } });
    return { itemsCreats: r.creats, itemsActualitzats: r.actualitzats, registres, detall: { pagines: r.pagines, llegits: r.files, incremental: !!cursor } };
  });
}

// ─── Convenis ────────────────────────────────────────────────────────────────

export function syncConvenis(dip: Diputacio, opts: OpcionsSync = {}) {
  return executa(dip, "CONVENIS", opts, async ({ cursor }) => {
    if (!dip.codiEns) throw new Error("Institució sense codiEns");
    // `like '%codi%'` dona HTTP 500 (timeout) a Socrata: cerca de text ($q, indexada) + filtre exacte aquí
    const codi = dip.codiEns;
    const r = await recorre(DATASETS.CONVENIS, { q: codi, ...(cursor ? { where: `:updated_at > ${soqlData(cursor)}` } : {}) }, opts, async (rows) => {
      let creats = 0, actualitzats = 0;
      const propis = rows.filter((x) => String(x.codi_aoc_organismes_signants ?? "").split(/[;,\s]+/).includes(codi));
      for (const f of propis.map(mapejaConveni).filter((x) => x.externalId)) {
        const { externalId, raw, ...rest } = f;
        const ex = await prisma.diputacioConveni.findUnique({ where: { diputacioId_externalId: { diputacioId: dip.id, externalId } }, select: { id: true } });
        const data = { ...rest, raw: raw as Prisma.InputJsonValue, syncedAt: new Date() };
        if (ex) {
          await prisma.diputacioConveni.update({ where: { id: ex.id }, data: { ...data, indexatAt: null } });
          actualitzats++;
        } else {
          await prisma.diputacioConveni.create({ data: { diputacioId: dip.id, externalId, ...data } });
          creats++;
        }
      }
      return { creats, actualitzats };
    });
    const registres = await prisma.diputacioConveni.count({ where: { diputacioId: dip.id } });
    return { itemsCreats: r.creats, itemsActualitzats: r.actualitzats, registres, detall: { llegits: r.files } };
  });
}

// ─── Pressupostos (aprovat i liquidat) ───────────────────────────────────────

function syncPressupostFase(dip: Diputacio, opts: OpcionsSync, fase: "APROVAT" | "LIQUIDAT") {
  const dataset: SyncDataset = fase === "APROVAT" ? "PRESSUPOSTOS" : "LIQUIDACIO";
  const socrata = fase === "APROVAT" ? DATASETS.PRESSUPOST : DATASETS.LIQUIDACIO;
  return executa(dip, dataset, opts, async ({ cursor }) => {
    if (!dip.codiEns) throw new Error("Institució sense codiEns");
    const fontUrl = urlDataset(socrata);
    const r = await recorre(socrata, { where: ambCursor(`codi_ens = ${soqlText(dip.codiEns)}`, cursor) }, opts, async (rows) => {
      const files = rows.map((x) => mapejaPressupost(x, fase)).filter((x): x is NonNullable<typeof x> => !!x);
      const unics = new Map(files.map((f) => [f.clau, f]));
      const existents = await prisma.diputacioPressupost.findMany({ where: { diputacioId: dip.id, clau: { in: Array.from(unics.keys()) } }, select: { id: true, clau: true } });
      const perClau = new Map(existents.map((e) => [e.clau!, e.id]));
      const nous = Array.from(unics.values()).filter((f) => !perClau.has(f.clau));
      if (nous.length) await prisma.diputacioPressupost.createMany({ data: nous.map((f) => ({ diputacioId: dip.id, ...f, fontUrl, syncedAt: new Date() })), skipDuplicates: true });
      const upd = Array.from(unics.values()).filter((f) => perClau.has(f.clau));
      for (let i = 0; i < upd.length; i += 200) {
        await prisma.$transaction(upd.slice(i, i + 200).map((f) => prisma.diputacioPressupost.update({ where: { id: perClau.get(f.clau)! }, data: { ...f, fontUrl, syncedAt: new Date() } })));
      }
      return { creats: nous.length, actualitzats: upd.length };
    });
    // Files antigues del sync trencat (sense clau): ja no són fiables
    await prisma.diputacioPressupost.deleteMany({ where: { diputacioId: dip.id, clau: null } });
    const registres = await prisma.diputacioPressupost.count({ where: { diputacioId: dip.id, fase } });
    return { itemsCreats: r.creats, itemsActualitzats: r.actualitzats, registres, detall: { llegits: r.files } };
  });
}

export const syncPressupostos = (dip: Diputacio, opts: OpcionsSync = {}) => syncPressupostFase(dip, opts, "APROVAT");
export const syncLiquidacio = (dip: Diputacio, opts: OpcionsSync = {}) => syncPressupostFase(dip, opts, "LIQUIDAT");

export function syncDeute(dip: Diputacio, opts: OpcionsSync = {}) {
  return executa(dip, "DEUTE", { ...opts, complet: true }, async () => {
    if (!dip.codiEns) throw new Error("Institució sense codiEns");
    let creats = 0, actualitzats = 0;
    for await (const rows of paginesSocrata(DATASETS.DEUTE, { where: `codi_ens = ${soqlText(dip.codiEns)}` })) {
      for (const r of rows) {
        const any = int(r.any);
        const deuteViu = num(r.deute_viu);
        if (!any || deuteViu === null) continue;
        const ex = await prisma.diputacioDeute.findUnique({ where: { diputacioId_any: { diputacioId: dip.id, any } } });
        await prisma.diputacioDeute.upsert({
          where: { diputacioId_any: { diputacioId: dip.id, any } },
          create: { diputacioId: dip.id, any, deuteViu, cens: int(r.cens) },
          update: { deuteViu, cens: int(r.cens), syncedAt: new Date() },
        });
        if (ex) actualitzats++;
        else creats++;
      }
    }
    return { itemsCreats: creats, itemsActualitzats: actualitzats, registres: creats + actualitzats };
  });
}

// ─── Retribucions ────────────────────────────────────────────────────────────

export function syncRetribucions(dip: Diputacio, opts: OpcionsSync = {}) {
  return executa(dip, "RETRIBUCIONS", opts, async () => {
    const urls = fontsHtml(dip.slug, dip.config).retribucions ?? [];
    if (!urls.length) return { status: "OMES", itemsCreats: 0, itemsActualitzats: 0, error: "Sense font de retribucions configurada per a aquesta institució" };
    const any = new Date().getUTCFullYear();
    let creats = 0, actualitzats = 0;
    const errors: string[] = [];
    let total = 0;
    for (const url of urls) {
      try {
        const rows = await scrapeRetribucionsUrl(url);
        total += rows.length;
        for (const r of rows) {
          const where = { diputacioId_any_nom: { diputacioId: dip.id, any, nom: r.nom } };
          const ex = await prisma.diputacioRetribucio.findUnique({ where, select: { id: true } });
          const data = {
            grupPolitic: r.grupPolitic, carrec: r.carrec, regimDedicacio: r.regimDedicacio, dedicacioPct: r.dedicacioPct,
            importAnualBrut: r.importAnualBrut, dietaPerSessio: r.dietaPerSessio, tipus: r.tipus, notes: r.notes, fontUrl: url, syncedAt: new Date(),
          };
          if (ex) {
            await prisma.diputacioRetribucio.update({ where: { id: ex.id }, data });
            actualitzats++;
          } else {
            await prisma.diputacioRetribucio.create({ data: { diputacioId: dip.id, any, nom: r.nom, ...data } });
            creats++;
          }
        }
      } catch (err) {
        errors.push(`${url}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (total === 0) throw new Error(errors[0] ?? "Cap taula de retribucions reconeguda a les pàgines font (pot haver canviat el disseny)");
    const registres = await prisma.diputacioRetribucio.count({ where: { diputacioId: dip.id } });
    return { itemsCreats: creats, itemsActualitzats: actualitzats, registres, detall: { any, files: total, avisos: errors } };
  });
}

// ─── Actes ───────────────────────────────────────────────────────────────────

export function syncActes(dip: Diputacio, opts: OpcionsSync = {}) {
  return executa(dip, "ACTES", opts, async ({ complet }) => {
    const fonts = fontsHtml(dip.slug, dip.config).actes ?? [];
    if (!fonts.length) return { status: "OMES", itemsCreats: 0, itemsActualitzats: 0, error: "Sense font d'actes verificada per a aquesta institució" };
    const existents = await prisma.diputacioActa.findMany({ where: { diputacioId: dip.id }, select: { id: true, pdfUrl: true, paginaUrl: true, titol: true, data: true, organ: true, tipusDocument: true } });
    const perPdf = new Map(existents.filter((e) => e.pdfUrl).map((e) => [e.pdfUrl!, e]));
    const conegudes = new Set(existents.flatMap((e) => [e.pdfUrl, e.paginaUrl]).filter((x): x is string => !!x));
    let creats = 0, actualitzats = 0;
    const avisos: string[] = [];
    for (const font of fonts) {
      let rows;
      try {
        rows = await scrapeActes(font, { complet, conegudes });
      } catch (err) {
        avisos.push(`${font.tipus}: ${err instanceof Error ? err.message : String(err)}`);
        continue;
      }
      for (const r of rows) {
        const ex = perPdf.get(r.pdfUrl);
        const data = r.data ?? ex?.data ?? new Date();
        if (ex) {
          if (ex.titol !== r.titol || ex.organ !== r.organ || ex.tipusDocument !== r.tipusDocument || (r.data && ex.data.getTime() !== r.data.getTime())) {
            await prisma.diputacioActa.update({ where: { id: ex.id }, data: { titol: r.titol, organ: r.organ, tipusDocument: r.tipusDocument, data, paginaUrl: r.paginaUrl, indexatAt: null } });
            actualitzats++;
          }
          continue;
        }
        const nova = await prisma.diputacioActa.create({
          data: { diputacioId: dip.id, organ: r.organ, tipusDocument: r.tipusDocument, data, titol: r.titol, pdfUrl: r.pdfUrl, paginaUrl: r.paginaUrl },
          select: { id: true, pdfUrl: true, paginaUrl: true, titol: true, data: true, organ: true, tipusDocument: true },
        });
        perPdf.set(r.pdfUrl, nova);
        creats++;
      }
    }
    // Text dels PDFs pendents (els més recents primer, amb límit per execució)
    const maxPdfs = opts.maxPdfs ?? (complet ? 40 : 12);
    const pendents = await prisma.diputacioActa.findMany({
      where: { diputacioId: dip.id, textExtret: null, textError: null, pdfUrl: { not: null } },
      orderBy: { data: "desc" },
      take: maxPdfs,
      select: { id: true, pdfUrl: true, titol: true },
    });
    let textos = 0;
    for (const p of pendents) {
      if (opts.cancel?.()) break;
      opts.onProgres?.(`${dip.nom}: extraient text de «${p.titol ?? "acta"}»`);
      const { text, error } = await extractActaText(p.pdfUrl!);
      await prisma.diputacioActa.update({ where: { id: p.id }, data: { textExtret: text, textError: error, indexatAt: null } });
      if (text) textos++;
    }
    const restants = await prisma.diputacioActa.count({ where: { diputacioId: dip.id, textExtret: null, textError: null } });
    const registres = await prisma.diputacioActa.count({ where: { diputacioId: dip.id } });
    if (avisos.length && creats + actualitzats === 0 && registres === 0) throw new Error(avisos.join(" · "));
    return { itemsCreats: creats, itemsActualitzats: actualitzats, registres, detall: { textosExtrets: textos, pendentsDeText: restants, avisos } };
  });
}

// ─── Agenda ──────────────────────────────────────────────────────────────────

export function syncAgenda(dip: Diputacio, opts: OpcionsSync = {}) {
  return executa(dip, "AGENDA", opts, async ({ complet }) => {
    if (!fontsHtml(dip.slug, dip.config).agendaDiba) {
      return { status: "OMES", itemsCreats: 0, itemsActualitzats: 0, error: "Sense font automàtica d'agenda (entrada manual)" };
    }
    const rows = await fetchAgendaBarcelona({ complet });
    const unics = new Map(rows.map((r) => [r.externalId, r]));
    let creats = 0, actualitzats = 0;
    const ids = Array.from(unics.keys());
    for (let i = 0; i < ids.length; i += 1000) {
      const lot = ids.slice(i, i + 1000);
      const existents = await prisma.diputacioAgendaEntry.findMany({ where: { diputacioId: dip.id, externalId: { in: lot } }, select: { id: true, externalId: true } });
      const perExt = new Map(existents.map((e) => [e.externalId!, e.id]));
      const dades = (r: (typeof rows)[number]) => ({ persona: r.persona, data: r.data, horaInici: r.horaInici, activitat: r.activitat, lloc: r.lloc, url: r.url, descripcio: r.descripcio, font: "AUTO" });
      const nous = lot.filter((id) => !perExt.has(id)).map((id) => unics.get(id)!);
      if (nous.length) {
        await prisma.diputacioAgendaEntry.createMany({ data: nous.map((r) => ({ diputacioId: dip.id, externalId: r.externalId, ...dades(r) })), skipDuplicates: true });
        creats += nous.length;
      }
      const upd = lot.filter((id) => perExt.has(id));
      for (let j = 0; j < upd.length; j += 200) {
        await prisma.$transaction(upd.slice(j, j + 200).map((id) => prisma.diputacioAgendaEntry.update({ where: { id: perExt.get(id)! }, data: dades(unics.get(id)!) })));
      }
      actualitzats += upd.length;
    }
    const registres = await prisma.diputacioAgendaEntry.count({ where: { diputacioId: dip.id } });
    return { itemsCreats: creats, itemsActualitzats: actualitzats, registres, detall: { llegits: rows.length } };
  });
}

// ─── Orquestració ────────────────────────────────────────────────────────────

const FUNCIONS: Record<SyncDataset, (dip: Diputacio, opts: OpcionsSync) => Promise<SyncResult>> = {
  LICITACIONS: syncLicitacions,
  MENORS: syncMenors,
  SUBVENCIONS: syncSubvencions,
  CONVENIS: syncConvenis,
  PRESSUPOSTOS: syncPressupostos,
  LIQUIDACIO: syncLiquidacio,
  DEUTE: syncDeute,
  RETRIBUCIONS: syncRetribucions,
  ACTES: syncActes,
  AGENDA: syncAgenda,
};

export function esSyncDataset(v: unknown): v is SyncDataset {
  return typeof v === "string" && (SYNC_DATASETS as readonly string[]).includes(v);
}

/** Sincronitza els datasets indicats (o tots) d'una institució. */
export async function syncDiputacio(diputacio: Diputacio, datasets?: SyncDataset[], opts: OpcionsSync = {}): Promise<SyncResult[]> {
  const wanted = datasets?.length ? SYNC_DATASETS.filter((d) => datasets.includes(d)) : [...SYNC_DATASETS];
  const results: SyncResult[] = [];
  for (const d of wanted) {
    if (opts.cancel?.()) break;
    results.push(await FUNCIONS[d](diputacio, opts));
  }
  return results;
}

/** Sincronitza totes les institucions ACTIVES seqüencialment (no satura les fonts). */
export async function syncAllDiputacions(datasets?: SyncDataset[], opts: OpcionsSync = {}): Promise<Record<string, SyncResult[]>> {
  const { asseguraCataleg } = await import("./cataleg");
  await asseguraCataleg();
  const diputacions = await prisma.diputacio.findMany({ where: { actiu: true }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] });
  const out: Record<string, SyncResult[]> = {};
  for (const d of diputacions) {
    if (opts.cancel?.()) break;
    out[d.slug] = await syncDiputacio(d, datasets, opts);
  }
  return out;
}
