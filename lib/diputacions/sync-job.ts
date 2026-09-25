/**
 * Orquestra la sincronització de dades públiques de les diputacions.
 * Cada funció `sync<Dataset>` fa la crida externa, escriu/actualitza les
 * files a Prisma i retorna un recompte — cridada tant pel cron
 * (instrumentation-node.ts) com per l'endpoint admin "Sincronitzar ara"
 * (app/api/institucions/diputacions/sync/route.ts).
 */

import { prisma } from "@/lib/prisma";
import type { Diputacio } from "@prisma/client";
import { fetchPressupostosEns, fetchLicitacionsEns } from "./aoc-client";
import { scrapeRetribucionsUrl, RETRIBUCIONS_URLS } from "./retribucions-scraper";
import { scrapeActesLlistat, extractActaText, ACTES_SOURCES } from "./actes-scraper";
import { fetchAgendaBarcelona } from "./agenda-barcelona";
import { generateEmbedding } from "@/lib/embeddings";

export type SyncDataset = "PRESSUPOSTOS" | "LICITACIONS" | "RETRIBUCIONS" | "ACTES" | "AGENDA";

export interface SyncResult {
  dataset: SyncDataset;
  status: "OK" | "ERROR";
  itemsCreats: number;
  itemsActualitzats: number;
  error?: string;
}

async function logSync(diputacioId: string, result: SyncResult, startedAt: Date) {
  await prisma.diputacioSyncLog.create({
    data: {
      diputacioId,
      dataset: result.dataset,
      status: result.status,
      itemsCreats: result.itemsCreats,
      itemsActualitzats: result.itemsActualitzats,
      error: result.error,
      startedAt,
      finishedAt: new Date(),
    },
  });
}

function toDecimal(v: number | string | undefined | null): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : v;
  return Number.isFinite(n) ? n : null;
}

function parseDataAoc(v: string | undefined | null): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ─── Pressupostos ───────────────────────────────────────────────────────────

export async function syncPressupostos(diputacio: Diputacio): Promise<SyncResult> {
  const startedAt = new Date();
  const result: SyncResult = { dataset: "PRESSUPOSTOS", status: "OK", itemsCreats: 0, itemsActualitzats: 0 };
  try {
    if (!diputacio.codiEns) throw new Error("Diputació sense codiEns configurat");
    const records = await fetchPressupostosEns(diputacio.codiEns);

    // Només ens interessa la classificació econòmica agregada per no inflar la
    // taula amb milers de línies de detall d'aplicació pressupostària.
    const despeses = records.filter(
      (r) => r.tipus_partida?.toLowerCase().includes("despes") && r.tipus_classif?.toLowerCase().includes("econ")
    );

    for (const r of despeses) {
      const anyExercici = Number(r.any_exercici);
      const importVal = toDecimal(r.import);
      if (!anyExercici || importVal === null) continue;

      const existing = await prisma.diputacioPressupost.findFirst({
        where: {
          diputacioId: diputacio.id,
          anyExercici,
          classificacioTipus: "economica",
          classificacioCodi: r.codi_pantalla || null,
        },
      });
      const data = {
        diputacioId: diputacio.id,
        anyExercici,
        classificacioTipus: "economica",
        classificacioCodi: r.codi_pantalla || null,
        concepte: r.descripció || null,
        import: importVal,
        fontUrl: "https://dadesobertes.seu-e.cat/dataset/ge-p-pressupostos-per-programes-detallat",
        syncedAt: new Date(),
      };
      if (existing) {
        await prisma.diputacioPressupost.update({ where: { id: existing.id }, data });
        result.itemsActualitzats++;
      } else {
        await prisma.diputacioPressupost.create({ data });
        result.itemsCreats++;
      }
    }
  } catch (err) {
    result.status = "ERROR";
    result.error = err instanceof Error ? err.message : String(err);
  }
  await logSync(diputacio.id, result, startedAt);
  return result;
}

// ─── Licitacions ────────────────────────────────────────────────────────────

export async function syncLicitacions(diputacio: Diputacio): Promise<SyncResult> {
  const startedAt = new Date();
  const result: SyncResult = { dataset: "LICITACIONS", status: "OK", itemsCreats: 0, itemsActualitzats: 0 };
  try {
    const records = await fetchLicitacionsEns(diputacio.nom);

    for (const r of records) {
      const expedient = r.CODI_EXPEDIENT || null;
      const objecte = r.OBJECTE_CONTRACTE || r.DENOMINACIO || "(sense objecte)";
      if (!expedient) continue; // sense identificador estable no podem deduplicar

      const existing = await prisma.diputacioLicitacio.findFirst({
        where: { diputacioId: diputacio.id, expedient },
      });
      const data = {
        diputacioId: diputacio.id,
        expedient,
        objecte,
        adjudicatari: r.DENOMINACIO_ADJUDICATARI || null,
        importAdjudicacio: toDecimal(r.IMPORT_ADJUDICACIO_AMB_IVA ?? r.IMPORT_ADJUDICACIO_SENSE_IVA),
        dataPublicacio: parseDataAoc(r.DATA_PUBLICACIO_ANUNCI),
        dataAdjudicacio: parseDataAoc(r.DATA_ADJUDICACIO_CONTRACTE),
        estat: r.RESULTAT || null,
        url: r.ENLLAC_PUBLICACIO || r.URL_JSON_ADJUDICACIO || null,
        syncedAt: new Date(),
      };
      if (existing) {
        await prisma.diputacioLicitacio.update({ where: { id: existing.id }, data });
        result.itemsActualitzats++;
      } else {
        await prisma.diputacioLicitacio.create({ data });
        result.itemsCreats++;
      }
    }
  } catch (err) {
    result.status = "ERROR";
    result.error = err instanceof Error ? err.message : String(err);
  }
  await logSync(diputacio.id, result, startedAt);
  return result;
}

// ─── Retribucions ───────────────────────────────────────────────────────────

export async function syncRetribucions(diputacio: Diputacio): Promise<SyncResult> {
  const startedAt = new Date();
  const result: SyncResult = { dataset: "RETRIBUCIONS", status: "OK", itemsCreats: 0, itemsActualitzats: 0 };
  try {
    const entry = RETRIBUCIONS_URLS.find((u) => u.slug === diputacio.slug);
    if (!entry) throw new Error("Sense URL de retribucions configurada");

    const rows = await scrapeRetribucionsUrl(entry.url);
    const any = new Date().getFullYear();

    for (const r of rows) {
      const existing = await prisma.diputacioRetribucio.findUnique({
        where: { diputacioId_any_nom: { diputacioId: diputacio.id, any, nom: r.nom } },
      });
      const data = {
        diputacioId: diputacio.id,
        any,
        nom: r.nom,
        grupPolitic: r.grupPolitic,
        carrec: r.carrec,
        regimDedicacio: r.regimDedicacio,
        importAnualBrut: r.importAnualBrut,
        dietaPerSessio: r.dietaPerSessio,
        fontUrl: entry.url,
        syncedAt: new Date(),
      };
      if (existing) {
        await prisma.diputacioRetribucio.update({ where: { id: existing.id }, data });
        result.itemsActualitzats++;
      } else {
        await prisma.diputacioRetribucio.create({ data });
        result.itemsCreats++;
      }
    }
    if (rows.length === 0) {
      result.status = "ERROR";
      result.error = "Cap taula de retribucions reconeguda a la pàgina font (pot haver canviat el disseny)";
    }
  } catch (err) {
    result.status = "ERROR";
    result.error = err instanceof Error ? err.message : String(err);
  }
  await logSync(diputacio.id, result, startedAt);
  return result;
}

// ─── Actes ───────────────────────────────────────────────────────────────────

export async function syncActes(diputacio: Diputacio): Promise<SyncResult> {
  const startedAt = new Date();
  const result: SyncResult = { dataset: "ACTES", status: "OK", itemsCreats: 0, itemsActualitzats: 0 };
  try {
    const source = ACTES_SOURCES.find((s) => s.slug === diputacio.slug);
    if (!source) {
      // Font no implementada per aquesta diputació (vegeu actes-scraper.ts) —
      // no és un error, simplement no hi ha res a fer.
      result.error = "Font d'actes no disponible per aquesta diputació";
      await logSync(diputacio.id, result, startedAt);
      return result;
    }

    const rows = await scrapeActesLlistat(source);

    for (const r of rows) {
      const existing = await prisma.diputacioActa.findFirst({
        where: { diputacioId: diputacio.id, pdfUrl: r.pdfUrl },
      });
      if (existing) continue; // les actes ja capturades no canvien

      const textExtret = await extractActaText(r.pdfUrl);
      let embedding: number[] | null = null;
      if (textExtret) {
        try {
          embedding = await generateEmbedding(`${r.titol}\n\n${textExtret.slice(0, 4000)}`);
        } catch {
          embedding = null;
        }
      }

      await prisma.diputacioActa.create({
        data: {
          diputacioId: diputacio.id,
          organ: r.organ,
          data: r.data ?? new Date(),
          titol: r.titol,
          pdfUrl: r.pdfUrl,
          textExtret,
          embedding: embedding ? (embedding as unknown as object) : undefined,
          embeddingModel: embedding ? "default" : undefined,
          embeddingAt: embedding ? new Date() : undefined,
        },
      });
      result.itemsCreats++;
    }
  } catch (err) {
    result.status = "ERROR";
    result.error = err instanceof Error ? err.message : String(err);
  }
  await logSync(diputacio.id, result, startedAt);
  return result;
}

// ─── Agenda (només Barcelona — resta és manual, vegeu app/api/.../agenda) ────

export async function syncAgenda(diputacio: Diputacio): Promise<SyncResult> {
  const startedAt = new Date();
  const result: SyncResult = { dataset: "AGENDA", status: "OK", itemsCreats: 0, itemsActualitzats: 0 };
  try {
    if (diputacio.slug !== "barcelona") {
      result.error = "Sense font automàtica d'agenda per aquesta diputació (entrada manual)";
      await logSync(diputacio.id, result, startedAt);
      return result;
    }

    const rows = await fetchAgendaBarcelona();
    for (const r of rows) {
      const existing = await prisma.diputacioAgendaEntry.findUnique({
        where: { diputacioId_externalId: { diputacioId: diputacio.id, externalId: r.externalId } },
      });
      const data = {
        diputacioId: diputacio.id,
        persona: r.persona,
        data: r.data,
        horaInici: r.horaInici,
        activitat: r.activitat,
        lloc: r.lloc,
        font: "AUTO",
        externalId: r.externalId,
      };
      if (existing) {
        await prisma.diputacioAgendaEntry.update({ where: { id: existing.id }, data });
        result.itemsActualitzats++;
      } else {
        await prisma.diputacioAgendaEntry.create({ data });
        result.itemsCreats++;
      }
    }
  } catch (err) {
    result.status = "ERROR";
    result.error = err instanceof Error ? err.message : String(err);
  }
  await logSync(diputacio.id, result, startedAt);
  return result;
}

// ─── Orquestració completa ──────────────────────────────────────────────────

/** Sincronitza tots els datasets automatitzats d'una diputació. */
export async function syncDiputacio(diputacio: Diputacio, datasets?: SyncDataset[]): Promise<SyncResult[]> {
  const wanted = new Set(datasets ?? ["PRESSUPOSTOS", "LICITACIONS", "RETRIBUCIONS", "ACTES", "AGENDA"]);
  const results: SyncResult[] = [];

  if (wanted.has("PRESSUPOSTOS")) results.push(await syncPressupostos(diputacio));
  if (wanted.has("LICITACIONS")) results.push(await syncLicitacions(diputacio));
  if (wanted.has("RETRIBUCIONS")) results.push(await syncRetribucions(diputacio));
  if (wanted.has("ACTES")) results.push(await syncActes(diputacio));
  if (wanted.has("AGENDA")) results.push(await syncAgenda(diputacio));

  return results;
}

/** Sincronitza les 4 diputacions seqüencialment (evita saturar les fonts externes). */
export async function syncAllDiputacions(datasets?: SyncDataset[]): Promise<Record<string, SyncResult[]>> {
  const diputacions = await prisma.diputacio.findMany();
  const out: Record<string, SyncResult[]> = {};
  for (const d of diputacions) {
    out[d.slug] = await syncDiputacio(d, datasets);
  }
  return out;
}
