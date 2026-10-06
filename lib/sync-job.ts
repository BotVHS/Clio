/**
 * Full sync job: fetch interventions → save to DB → download PDF → extract text.
 * Used by both the admin API routes and the automatic scheduler.
 */

import { ROLS_ADMIN } from "@/lib/roles";
import { prisma } from "@/lib/prisma";
import { indexIntervencio } from "@/lib/meilisearch";
import { TipusIntervencio, TipusSessio } from "@prisma/client";
import { getParlamentPersons } from "@/lib/parlament";
import type { ParlamentIntervencio } from "@/lib/parlament";
import { fetchAllPersonInterventions } from "@/lib/parlament-fetch";
import { extractTextFromPdf } from "@/lib/pdf-extract";

// ─── Mapping helpers ────────────────────────────────────────────────────────

function actuacioToTipus(actuacio: string): TipusIntervencio {
  const a = actuacio.toLowerCase().trim();
  if (a.includes("pregunta")) return TipusIntervencio.PREGUNTA_GOVERN;
  if (a.includes("resposta")) return TipusIntervencio.RESPOSTA_GOVERN;
  if (a.includes("defensa") || a.includes("presentació"))
    return TipusIntervencio.DEFENSA_PROPOSICIO;
  if (a.includes("compareixença") || a.includes("compareixenca"))
    return TipusIntervencio.COMPAREIXENCA_EXPOSICIO;
  if (a.includes("sessió informativa") || a.includes("sessio informativa"))
    return TipusIntervencio.SESSIO_INFORMATIVA;
  if (a.includes("proposta") || a.includes("resolució"))
    return TipusIntervencio.PROPOSTA_RESOLUCIO;
  if (a.includes("debat")) return TipusIntervencio.DEBAT_GENERAL;
  return TipusIntervencio.POSICIONAMENT;
}

function organToTipusSessio(organ: string): TipusSessio {
  const o = organ.toLowerCase().trim();
  // Only PLE if the organ IS the plenary: "Ple", "Ple del Parlament", etc.
  // Avoid false positives like "Aplicació", "Temple", committee names with "ple" inside.
  if (/^ple(\s|$)/.test(o) || /^parlament(\s|$)/.test(o)) return TipusSessio.PLE;
  return TipusSessio.COMISSIO;
}

function parseDataReunio(data: string): Date | null {
  const m = data.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  return new Date(
    `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}T00:00:00.000Z`
  );
}

function extractComissioName(organ: string): string | null {
  const o = organ.trim();
  if (/^(ple|junta)/i.test(o)) return null;
  return o || null;
}

async function findExisting(item: ParlamentIntervencio, data: Date) {
  return prisma.intervencio.findFirst({
    where: {
      politic: item.intervinent,
      data: {
        gte: new Date(data.getTime()),
        lt: new Date(data.getTime() + 86_400_000),
      },
      // Both expedient AND actuacio must match — the same process can have
      // multiple interventions of different types (e.g., question + defence).
      tags: { hasEvery: [item.expedient, item.actuacio].filter(Boolean) as string[] },
    },
    select: { id: true, textComplet: true, tipusSessio: true, comissioId: true, paginesPDF: true },
  });
}

// ─── Core save+extract ───────────────────────────────────────────────────────

// PERF-013: Map de comissions pre-carregat per evitar N queries dins el bucle
type ComissioEntry = { id: string; nom: string };

function findComissioInMap(
  comissioName: string,
  comissioMap: Map<string, ComissioEntry>
): string | undefined {
  const nameLower = comissioName.toLowerCase();
  const entries = Array.from(comissioMap.entries());
  for (const [keyLower, entry] of entries) {
    if (nameLower.includes(keyLower) || keyLower.includes(nameLower)) {
      return entry.id;
    }
  }
  return undefined;
}

async function processItem(
  item: ParlamentIntervencio,
  autorId: string,
  pdfCache: Map<string, Buffer>,
  comissioMap: Map<string, ComissioEntry>
): Promise<"created" | "updated" | "skipped"> {
  const data = parseDataReunio(item.data);
  if (!data) throw new Error(`Data invàlida: "${item.data}"`);

  const existing = await findExisting(item, data);

  // Extract PDF text if available, filtered to only the intervinent's speech.
  // Falls back to locating the page via the expedient number when
  // parlament.cat hasn't indexed dspcStartPage/dspcEndPage yet.
  let resolvedPageRef: string | null = null;
  async function getPdfText(): Promise<string | null> {
    if (!item.pdfUrl) return null;
    const result = await extractTextFromPdf(
      item.pdfUrl,
      item.dspcStartPage,
      item.dspcEndPage,
      pdfCache,
      item.intervinent,
      item.expedient
    );
    if (!result) return null;
    resolvedPageRef =
      result.startPage === result.endPage
        ? `Pàgina ${result.startPage}`
        : `Pàgines ${result.startPage}-${result.endPage}`;
    return result.text;
  }

  // Existing record → back-fill text and/or fix wrong tipusSessio
  if (existing) {
    const correctTipusSessio = organToTipusSessio(item.organ);
    const wrongType = existing.tipusSessio !== correctTipusSessio;

    // Resolve comissioId if the type is being corrected to COMISSIO
    let correctedComissioId: string | null | undefined;
    if (wrongType && correctTipusSessio === TipusSessio.COMISSIO) {
      const comissioName = extractComissioName(item.organ);
      correctedComissioId = comissioName ? (findComissioInMap(comissioName, comissioMap) ?? null) : null;
    }

    const needsTextFill = !existing.textComplet;
    if (needsTextFill || wrongType) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const patch: Record<string, any> = {};
      if (wrongType) {
        patch.tipusSessio = correctTipusSessio;
        patch.comissioId = correctedComissioId ?? existing.comissioId ?? null;
      }
      if (needsTextFill) {
        const textComplet = await getPdfText();
        if (textComplet) {
          patch.textComplet = textComplet;
          if (!existing.paginesPDF && item.pdfUrl && resolvedPageRef) {
            patch.paginesPDF = `${item.pdfUrl} (${resolvedPageRef})`;
          }
        }
      }
      if (Object.keys(patch).length > 0) {
        await prisma.intervencio.update({ where: { id: existing.id }, data: patch });
        return "updated";
      }
    }
    return "skipped";
  }

  // New record
  const tipusSessio = organToTipusSessio(item.organ);
  const tipusIntervencio = actuacioToTipus(item.actuacio);
  const comissioName = extractComissioName(item.organ);
  // PERF-013: Usa el map pre-carregat en lloc d'una query per item
  const comissioId = comissioName ? findComissioInMap(comissioName, comissioMap) : undefined;

  const pageRef =
    item.dspcStartPage && item.dspcEndPage
      ? item.dspcStartPage === item.dspcEndPage
        ? `Pàgina ${item.dspcStartPage}`
        : `Pàgines ${item.dspcStartPage}-${item.dspcEndPage}`
      : null;

  const tags = [
    item.expedient,
    item.dspc ? `DSPC ${item.dspc}` : null,
    item.actuacio,
  ].filter(Boolean) as string[];

  const textComplet = await getPdfText();
  const effectivePageRef = pageRef ?? resolvedPageRef;

  const intervencio = await prisma.intervencio.create({
    data: {
      autorId,
      politic: item.intervinent,
      data,
      tipusIntervencio,
      tipusSessio,
      resum: item.descripcio || null,
      textComplet,
      paginesPDF: item.pdfUrl
        ? `${item.pdfUrl}${effectivePageRef ? ` (${effectivePageRef})` : ""}`
        : effectivePageRef,
      tags,
      comissioId: comissioId ?? null,
      temesPrincipals: [],
    },
    include: { comissio: true },
  });

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await indexIntervencio(intervencio as any);
  } catch (e) {
    console.warn("[sync-job] Meilisearch index failed (non-fatal)", e);
  }

  return "created";
}

// ─── Public API ─────────────────────────────────────────────────────────────

export interface SyncJobResult {
  personId: string;
  fetched: number;
  fetchedComissio: number;
  created: number;
  updated: number;
  skipped: number;
  errors: number;
  errorSamples: Array<{ expedient: string; actuacio: string; message: string }>;
}

export async function runSyncJob(
  personIdFilter?: string
): Promise<SyncJobResult[]> {
  // Find an admin user to use as autor (required FK)
  const admin = await prisma.user.findFirst({
    where: { role: { in: [...ROLS_ADMIN] } },
    select: { id: true },
  });
  if (!admin) throw new Error("No admin user found");

  const allPersons = await getParlamentPersons();
  const persons = personIdFilter
    ? allPersons.filter((p) => p.id === personIdFilter)
    : allPersons;

  // PERF-013: Pre-carrega totes les comissions UNA sola vegada (no per cada item)
  const rawComissions = await prisma.comissio.findMany({ select: { id: true, nom: true } });
  const comissioMap = new Map<string, ComissioEntry>(
    rawComissions.map((c) => [c.nom.toLowerCase(), c])
  );

  const results: SyncJobResult[] = [];

  for (const person of persons) {
    const result: SyncJobResult = {
      personId: person.id,
      fetched: 0,
      fetchedComissio: 0,
      created: 0,
      updated: 0,
      skipped: 0,
      errors: 0,
      errorSamples: [],
    };

    try {
      const items = await fetchAllPersonInterventions(
        person.codiPersona,
        person.nomCerca
      );
      result.fetched = items.length;
      result.fetchedComissio = items.filter(
        (i) => organToTipusSessio(i.organ) === TipusSessio.COMISSIO
      ).length;

      const pdfCache = new Map<string, Buffer>();

      for (const item of items) {
        try {
          const outcome = await processItem(item, admin.id, pdfCache, comissioMap);
          if (outcome === "created") result.created++;
          else if (outcome === "updated") result.updated++;
          else result.skipped++;
        } catch (err) {
          result.errors++;
          const msg = err instanceof Error ? err.message : String(err);
          console.error(`[sync-job] Error processing ${item.expedient} (${item.actuacio}):`, err);
          if (result.errorSamples.length < 5) {
            result.errorSamples.push({ expedient: item.expedient, actuacio: item.actuacio, message: msg });
          }
        }
      }
    } catch (err) {
      result.errors++;
      console.error(`[sync-job] Error fetching ${person.id}:`, err);
    }

    console.log(
      `[sync-job] ${person.id}: fetched=${result.fetched} (comissio=${result.fetchedComissio}) created=${result.created} updated=${result.updated} skipped=${result.skipped} errors=${result.errors}`
    );
    results.push(result);
  }

  return results;
}
