/**
 * Tasques de fons d'Institucions (botons de /institucions/configuracio i cron):
 * sincronització (incremental o completa), alertes, anàlisi amb IA,
 * embeddings i reindexació. Una sola tasca alhora; el progrés es desa a
 * InstitucionsTasca (la UI el consulta cada pocs segons) i es pot cancel·lar.
 */

import { prisma } from "@/lib/prisma";
import type { Diputacio, Prisma } from "@prisma/client";
import { logger } from "@/lib/logger";
import { asseguraCataleg } from "./cataleg";
import { esSyncDataset, syncDiputacio, type SyncDataset } from "./sync-job";
import { actualitzaAlertes } from "./alertes";
import { EmbedderInstitucions, indexaInstitucio, meiliDisponible, reiniciaIndex } from "./cerca-index";
import { analitzaActa, redactaAlerta, QuotaEsgotadaError } from "./ia-analisi";
import { generarDetectorPatrons } from "./detector-patrons";
import { getConfig, quotaRestant } from "./config";

export const TIPUS_TASCA = ["SYNC", "SYNC_COMPLET", "ALERTES", "ANALISI_IA", "EMBEDDINGS", "REINDEX", "TOT"] as const;
export type TipusTasca = (typeof TIPUS_TASCA)[number];

export const TIPUS_TASCA_INFO: Record<TipusTasca, { label: string; descripcio: string }> = {
  SYNC: { label: "Sincronitza ara", descripcio: "Novetats de totes les fonts (incremental) + alertes + índex de cerca" },
  SYNC_COMPLET: { label: "Càrrega completa", descripcio: "Torna a baixar tot l'històric disponible de cada font" },
  ALERTES: { label: "Recalcula alertes", descripcio: "Executa els detectors deterministes (sense IA)" },
  ANALISI_IA: { label: "Analitza-ho tot amb IA", descripcio: "Resums i alertes de les actes, redacció de les alertes i informe per institució" },
  EMBEDDINGS: { label: "Generar embeddings", descripcio: "Vectors semàntics per a la cerca (dins del límit diari)" },
  REINDEX: { label: "Reindexar", descripcio: "Esborra i reconstrueix l'índex de cerca (reaprofita els embeddings desats)" },
  TOT: { label: "Fes-ho tot", descripcio: "Sincronitza, alertes, IA i embeddings" },
};

export function esTipusTasca(v: unknown): v is TipusTasca {
  return typeof v === "string" && (TIPUS_TASCA as readonly string[]).includes(v);
}

export interface ParamsTasca {
  slugs?: string[];
  datasets?: SyncDataset[];
  /** ANALISI_IA: màxim d'actes a analitzar en aquesta execució */
  maxActes?: number;
  /** ANALISI_IA: també re-analitza les ja analitzades */
  refer?: boolean;
}

const cancellacions = new Set<string>();
let enCurs: string | null = null;

const CADUCITAT_MS = 15 * 60_000;

/** Marca com a interrompudes les tasques «en curs» sense batec (reinici del servidor). */
export async function netejaTasquesPenjades(): Promise<void> {
  await prisma.institucionsTasca.updateMany({
    where: { estat: "EN_CURS", heartbeatAt: { lt: new Date(Date.now() - CADUCITAT_MS) } },
    data: { estat: "ERROR", missatge: "Interrompuda (el servidor s'ha reiniciat o la tasca s'ha penjat)", finishedAt: new Date() },
  });
}

export async function tascaEnCurs() {
  await netejaTasquesPenjades();
  return prisma.institucionsTasca.findFirst({ where: { estat: "EN_CURS" }, orderBy: { startedAt: "desc" } });
}

export function cancellaTasca(id: string): void {
  cancellacions.add(id);
}

class Progres {
  private ultim = 0;
  log: string[] = [];
  errors = 0;
  fet = 0;
  total = 0;
  fase = "";
  missatge = "";
  constructor(public id: string) {}
  cancel = () => cancellacions.has(this.id);
  async desa(forca = false) {
    const ara = Date.now();
    if (!forca && ara - this.ultim < 2000) return;
    this.ultim = ara;
    await prisma.institucionsTasca.update({
      where: { id: this.id },
      data: { fet: this.fet, total: this.total, fase: this.fase, missatge: this.missatge.slice(0, 500), errors: this.errors, log: this.log.slice(-40) as Prisma.InputJsonValue, heartbeatAt: new Date() },
    }).catch(() => null);
  }
  info(m: string) {
    this.missatge = m;
    void this.desa();
  }
  error(m: string) {
    this.errors++;
    this.log.push(`${new Date().toISOString().slice(11, 19)} ${m}`.slice(0, 400));
    void this.desa();
  }
}

async function institucions(params: ParamsTasca, nomesAmbDades = false): Promise<Diputacio[]> {
  await asseguraCataleg();
  if (params.slugs?.length) return prisma.diputacio.findMany({ where: { slug: { in: params.slugs } }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] });
  if (nomesAmbDades) {
    return prisma.diputacio.findMany({
      where: { OR: [{ actiu: true }, { licitacions: { some: {} } }, { subvencions: { some: {} } }, { actes: { some: {} } }] },
      orderBy: [{ ordre: "asc" }, { nom: "asc" }],
    });
  }
  return prisma.diputacio.findMany({ where: { actiu: true }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] });
}

// ─── Passos ──────────────────────────────────────────────────────────────────

async function pasSync(p: Progres, dips: Diputacio[], params: ParamsTasca, complet: boolean) {
  p.fase = complet ? "Càrrega completa" : "Sincronització";
  p.total = dips.length;
  p.fet = 0;
  const resum: Record<string, { creats: number; actualitzats: number; errors: string[] }> = {};
  for (const d of dips) {
    if (p.cancel()) return resum;
    const rs = await syncDiputacio(d, params.datasets, { complet, onProgres: (m) => p.info(m), cancel: p.cancel });
    resum[d.slug] = { creats: 0, actualitzats: 0, errors: [] };
    for (const r of rs) {
      resum[d.slug].creats += r.itemsCreats;
      resum[d.slug].actualitzats += r.itemsActualitzats;
      if (r.status === "ERROR") {
        resum[d.slug].errors.push(`${r.dataset}: ${r.error}`);
        p.error(`${d.nom} · ${r.dataset}: ${r.error}`);
      }
    }
    p.fet++;
    await p.desa(true);
  }
  return resum;
}

async function pasAlertes(p: Progres, dips: Diputacio[]) {
  p.fase = "Alertes";
  p.total = dips.length;
  p.fet = 0;
  let noves = 0;
  for (const d of dips) {
    if (p.cancel()) break;
    p.info(`${d.nom}: detectant alertes`);
    try {
      noves += (await actualitzaAlertes(d)).noves;
    } catch (err) {
      p.error(`${d.nom} · alertes: ${err instanceof Error ? err.message : String(err)}`);
    }
    p.fet++;
  }
  return { noves };
}

async function pasIndex(p: Progres, dips: Diputacio[], mode: "incremental" | "tot" | "embeddings") {
  if (!(await meiliDisponible())) {
    p.error("Meilisearch no disponible: s'omet la indexació (la cerca funcionarà en mode Postgres)");
    return { documents: 0, embeddings: 0 };
  }
  p.fase = mode === "embeddings" ? "Embeddings" : mode === "tot" ? "Reindexació" : "Índex de cerca";
  p.total = dips.length;
  p.fet = 0;
  const embedder = new EmbedderInstitucions(await quotaRestant("EMBEDDINGS"));
  let documents = 0;
  for (const d of dips) {
    if (p.cancel()) break;
    try {
      const r = await indexaInstitucio(d, { tot: mode === "tot", nomesEmbeddings: mode === "embeddings", embedder, onProgres: (m) => p.info(m), cancel: p.cancel });
      documents += r.documents;
      for (const e of r.errors) p.error(`${d.nom} · índex: ${e}`);
    } catch (err) {
      p.error(`${d.nom} · índex: ${err instanceof Error ? err.message : String(err)}`);
    }
    p.fet++;
    await p.desa(true);
  }
  if (embedder.desactivat && mode === "embeddings") p.error("El proveïdor d'embeddings ha fallat repetidament (revisa OLLAMA_HOST / OPENAI_API_KEY)");
  if (embedder.quota <= 0) p.error("S'ha arribat al límit diari d'embeddings; la resta es generarà demà o en ampliar-lo");
  return { documents, embeddings: embedder.nous, reutilitzats: embedder.reutilitzats };
}

async function pasIA(p: Progres, dips: Diputacio[], params: ParamsTasca) {
  p.fase = "Anàlisi amb IA";
  const ids = dips.map((d) => d.id);
  const actes = await prisma.diputacioActa.findMany({
    where: { diputacioId: { in: ids }, textExtret: { not: null }, ...(params.refer ? {} : { iaAt: null }) },
    orderBy: { data: "desc" },
    take: Math.min(params.maxActes ?? 200, 2000),
    select: { id: true, titol: true },
  });
  const alertes = await prisma.institucioAlerta.findMany({
    where: { diputacioId: { in: ids }, redaccioIa: null, severitat: { in: ["ALTA", "MITJANA"] }, estat: { not: "DESCARTADA" }, regla: { not: "ACTA_IA" } },
    orderBy: [{ import: "desc" }],
    take: 300,
    select: { id: true, titol: true },
  });
  p.total = actes.length + alertes.length + dips.length;
  p.fet = 0;
  let actesFetes = 0, alertesFetes = 0, informes = 0;
  const quota = () => quotaRestant("IA");
  try {
    for (const a of actes) {
      if (p.cancel()) break;
      if ((await quota()) <= 0) throw new QuotaEsgotadaError();
      p.info(`Acta: ${a.titol ?? a.id}`);
      try {
        if (await analitzaActa(a.id)) actesFetes++;
      } catch (err) {
        if (err instanceof QuotaEsgotadaError) throw err;
        p.error(`Acta «${a.titol}»: ${err instanceof Error ? err.message : String(err)}`);
      }
      p.fet++;
    }
    for (const a of alertes) {
      if (p.cancel()) break;
      if ((await quota()) <= 0) throw new QuotaEsgotadaError();
      p.info(`Alerta: ${a.titol}`);
      try {
        if (await redactaAlerta(a.id)) alertesFetes++;
      } catch (err) {
        if (err instanceof QuotaEsgotadaError) throw err;
        p.error(`Alerta «${a.titol}»: ${err instanceof Error ? err.message : String(err)}`);
      }
      p.fet++;
    }
    const any = new Date().getUTCFullYear();
    for (const d of dips) {
      if (p.cancel()) break;
      if ((await quota()) <= 0) throw new QuotaEsgotadaError();
      p.info(`${d.nom}: informe executiu`);
      try {
        const resultat = await generarDetectorPatrons(d.id, d.nom, any);
        await prisma.diputacioAnalisi.upsert({
          where: { diputacioId_anyExercici: { diputacioId: d.id, anyExercici: any } },
          update: { resultat: resultat as unknown as Prisma.InputJsonValue, generatPer: "TASCA", generatAt: new Date() },
          create: { diputacioId: d.id, anyExercici: any, resultat: resultat as unknown as Prisma.InputJsonValue, generatPer: "TASCA" },
        });
        informes++;
      } catch (err) {
        if (err instanceof QuotaEsgotadaError) throw err;
        p.error(`${d.nom} · informe: ${err instanceof Error ? err.message : String(err)}`);
      }
      p.fet++;
    }
  } catch (err) {
    if (err instanceof QuotaEsgotadaError) p.error(err.message);
    else throw err;
  }
  return { actes: actesFetes, alertes: alertesFetes, informes, pendentsActes: Math.max(0, actes.length - actesFetes) };
}

// ─── Execució ────────────────────────────────────────────────────────────────

async function executa(id: string, tipus: TipusTasca, params: ParamsTasca): Promise<void> {
  const p = new Progres(id);
  const resultat: Record<string, unknown> = {};
  try {
    const dips = await institucions(params, tipus === "REINDEX" || tipus === "EMBEDDINGS");
    if (tipus === "SYNC" || tipus === "SYNC_COMPLET" || tipus === "TOT") {
      resultat.sync = await pasSync(p, dips, params, tipus === "SYNC_COMPLET");
      resultat.alertes = await pasAlertes(p, dips);
      resultat.index = await pasIndex(p, dips, "incremental");
    }
    if (tipus === "ALERTES") {
      resultat.alertes = await pasAlertes(p, dips);
      resultat.index = await pasIndex(p, dips, "incremental");
    }
    if (tipus === "ANALISI_IA" || tipus === "TOT") {
      resultat.ia = await pasIA(p, dips, params);
      resultat.indexIa = await pasIndex(p, dips, "incremental");
    }
    if (tipus === "EMBEDDINGS" || tipus === "TOT") resultat.embeddings = await pasIndex(p, dips, "embeddings");
    if (tipus === "REINDEX") {
      if (await meiliDisponible()) {
        p.info("Esborrant l'índex…");
        await reiniciaIndex();
      }
      resultat.index = await pasIndex(p, dips, "tot");
    }
    const cancel = p.cancel();
    await prisma.institucionsTasca.update({
      where: { id },
      data: {
        estat: cancel ? "CANCELLADA" : "OK", fet: p.fet, total: p.total, errors: p.errors, log: p.log.slice(-40) as Prisma.InputJsonValue,
        missatge: cancel ? "Cancel·lada per l'usuari" : p.errors ? `Acabada amb ${p.errors} avisos` : "Acabada correctament",
        resultat: resultat as Prisma.InputJsonValue, finishedAt: new Date(), heartbeatAt: new Date(),
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err: msg, tipus }, "[institucions-tasca] error");
    await prisma.institucionsTasca.update({
      where: { id },
      data: { estat: "ERROR", missatge: msg.slice(0, 500), errors: p.errors + 1, log: [...p.log, msg].slice(-40) as Prisma.InputJsonValue, resultat: resultat as Prisma.InputJsonValue, finishedAt: new Date() },
    }).catch(() => null);
  } finally {
    cancellacions.delete(id);
    enCurs = null;
  }
}

/**
 * Llança una tasca en segon pla. Retorna l'id, o llança un error si ja n'hi ha
 * una en curs.
 */
export async function llancaTasca(tipus: TipusTasca, params: ParamsTasca = {}, userId?: string | null): Promise<string> {
  const actual = await tascaEnCurs();
  if (actual || enCurs) throw new Error(`Ja hi ha una tasca en curs (${actual?.tipus ?? "…"}); espera que acabi o cancel·la-la`);
  const net: ParamsTasca = {
    slugs: Array.isArray(params.slugs) ? params.slugs.filter((s) => typeof s === "string").slice(0, 100) : undefined,
    datasets: Array.isArray(params.datasets) ? params.datasets.filter(esSyncDataset) : undefined,
    maxActes: typeof params.maxActes === "number" ? Math.max(1, Math.min(2000, Math.floor(params.maxActes))) : undefined,
    refer: params.refer === true,
  };
  const t = await prisma.institucionsTasca.create({ data: { tipus, params: net as Prisma.InputJsonValue, userId: userId ?? null, fase: "En cua" } });
  enCurs = t.id;
  void executa(t.id, tipus, net);
  return t.id;
}

/** Execució síncrona per al cron (espera que acabi). */
export async function executaTascaCron(tipus: TipusTasca, params: ParamsTasca = {}): Promise<void> {
  const actual = await tascaEnCurs();
  if (actual || enCurs) {
    logger.warn({ tipus }, "[institucions-tasca] Ja hi ha una tasca en curs; el cron s'omet");
    return;
  }
  const t = await prisma.institucionsTasca.create({ data: { tipus, params: params as Prisma.InputJsonValue, userId: null, fase: "Cron" } });
  enCurs = t.id;
  await executa(t.id, tipus, params);
}

/** Cron nocturn: sincronització incremental (+ IA automàtica de les actes noves si està activada). */
export async function cronInstitucions(): Promise<void> {
  await executaTascaCron("SYNC");
  const config = await getConfig();
  if (config.autoAnalisi) await executaTascaCron("ANALISI_IA", { maxActes: 30 });
}
