/**
 * Dia D — lectura asíncrona de l'acta d'escrutini (NOMÉS servidor).
 *
 * Flux: foto desada xifrada → encuaLecturaActa(actaId) (limitador en procés, 2 alhora) →
 * llmComplete amb imatges (Anthropic només si l'elecció ho permet; si no, Ollama local
 * OLLAMA_OCR_MODEL) → JSON validat amb Zod → recompte ACTA_IA → validació aritmètica i
 * comparació amb el recompte paral·lel → estat de l'acta (mai VALIDADA: ho fa una persona).
 * Pla B: OCR (Tesseract/visió local) + LLM de text. Si hi ha discrepàncies, es crea una
 * incidència automàtica (idempotent).
 */

import type { DiaDEstatActa, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import { logger } from "./logger";
import { llmComplete, type LlmImage } from "./llm";
import { aRecompteComparable, comparaRecomptes, codiMesa, estatActaResultant, validaAritmetica, type ValorsActa, type RecompteComparable } from "./diad-core";
import { SISTEMA_ACTA, interpretaRespostaIA, promptActa, promptDesDeText, valorsActaDeIA } from "./diad-acta-ia-core";
import { llegeixFitxer } from "./diad-fitxers";
import { candidaturesDeMesa, configMunicipis, desaRecompte } from "./diad";
import { creaIncidencia } from "./diad-triatge";
import type { DiscrepanciesActa, ValorsExtretsIA } from "./diad-contracte";
import { resolAmbitMunicipi } from "./diad-territori";

const CONCURRENCIA = Number(process.env.DIAD_OCR_CONCURRENCIA || 2);
const cua: string[] = [];
const enCurs = new Set<string>();
let actius = 0;

/** Encua la lectura d'una acta (deduplicat; no bloqueja la petició). */
export function encuaLecturaActa(actaId: string): void {
  if (enCurs.has(actaId) || cua.includes(actaId)) return;
  cua.push(actaId);
  bombeja();
}

export function estatCuaOcr() {
  return { enCua: cua.length, enCurs: actius };
}

function bombeja() {
  while (actius < CONCURRENCIA && cua.length) {
    const id = cua.shift()!;
    actius++;
    enCurs.add(id);
    llegeixActa(id)
      .catch((err) => logger.error({ err: String(err), actaId: id }, "[diad] Error llegint l'acta"))
      .finally(() => {
        actius--;
        enCurs.delete(id);
        bombeja();
      });
  }
}

function recompteComparableDb(r: { votants: number; nuls: number; blanc: number; linies: { candidaturaId: string; vots: number }[] } | null, parcial = false): RecompteComparable | null {
  if (!r) return null;
  return { votants: r.votants, nuls: r.nuls, blanc: r.blanc, vots: Object.fromEntries(r.linies.map((l) => [l.candidaturaId, l.vots])), parcial };
}

/**
 * Recalcula la validació i les comparacions d'una acta a partir dels valors indicats
 * (lectura IA, xifres de l'interventor o revisió humana) i en desa `discrepancies`.
 */
export async function analitzaActa(
  actaId: string,
  valors: ValorsActa,
  opts: {
    validacioInterventor?: DiscrepanciesActa["validacioInterventor"];
    validacionsHumanes?: number;
    rebutjada?: boolean;
    noCanviarEstat?: boolean;
    /** Només desa si l'acta encara és en aquest estat (la lectura IA no trepitja una revisió humana feta mentrestant) */
    nomesSiEstat?: DiaDEstatActa;
  } = {}
): Promise<{ estat: DiaDEstatActa; discrepancies: DiscrepanciesActa }> {
  const acta = await prisma.diaDActa.findUniqueOrThrow({ where: { id: actaId }, include: { mesa: true } });
  const eleccio = await prisma.diaDEleccio.findUniqueOrThrow({ where: { id: acta.mesa.eleccioId } });
  const cands = candidaturesDeMesa(await prisma.diaDCandidatura.findMany({ where: { eleccioId: eleccio.id } }), acta.mesa.municipiIne);
  const poblacio = configMunicipis(eleccio)[acta.mesa.municipiIne]?.poblacio ?? resolAmbitMunicipi(acta.mesa.municipiIne).poblacio;
  const [interventor, provisional, altres, participacio] = await Promise.all([
    prisma.diaDRecompte.findUnique({ where: { mesaId_font: { mesaId: acta.mesaId, font: "INTERVENTOR" } }, include: { linies: true } }),
    prisma.diaDRecompte.findUnique({ where: { mesaId_font: { mesaId: acta.mesaId, font: "PROVISIONAL" } }, include: { linies: true } }),
    prisma.diaDRecompte.findMany({ where: { font: "ACTA_VALIDADA", mesa: { eleccioId: eleccio.id }, NOT: { mesaId: acta.mesaId } }, include: { linies: true }, take: 3000 }),
    prisma.diaDParticipacio.findUnique({ where: { mesaId_hora: { mesaId: acta.mesaId, hora: "20:00" } } }),
  ]);
  const validacio = validaAritmetica(valors, {
    tipus: eleccio.tipus,
    candidatures: cands,
    electorsOficial: acta.mesa.electors,
    poblacio,
    votantsLlista: participacio?.votants ?? null,
    altresActes: altres.map((r) => ({
      mesaId: r.mesaId,
      vector: vectorDb(r),
    })),
  });
  const propia = cands.find((c) => c.propia)?.id ?? null;
  const comparable = aRecompteComparable(valors);
  const comparacions: DiscrepanciesActa["comparacions"] = [];
  const ri = recompteComparableDb(interventor);
  if (ri) {
    const c = comparaRecomptes(comparable, ri, { propiaId: propia, candidatures: cands, codiFont: "PARALLEL" });
    comparacions.push({ font: "INTERVENTOR", coincideix: c.coincideix, problemes: c.problemes, transposicions: c.transposicions });
  }
  const rp = recompteComparableDb(provisional);
  if (rp) {
    const c = comparaRecomptes(comparable, rp, { propiaId: propia, candidatures: cands, codiFont: "PROVISIONAL" });
    comparacions.push({ font: "PROVISIONAL", coincideix: c.coincideix, problemes: c.problemes, transposicions: c.transposicions });
  }
  const anterior = (acta.discrepancies as DiscrepanciesActa | null) ?? null;
  const discrepancies: DiscrepanciesActa = {
    validacio,
    comparacions,
    validacioInterventor: opts.validacioInterventor ?? anterior?.validacioInterventor ?? null,
    valorsInterventor: anterior?.valorsInterventor ?? null,
  };
  const estat = estatActaResultant({ validacio, comparacions, validacionsHumanes: opts.validacionsHumanes, rebutjada: opts.rebutjada });
  const desat = await prisma.diaDActa.updateMany({
    where: { id: actaId, ...(opts.nomesSiEstat ? { estat: opts.nomesSiEstat } : {}) },
    data: { discrepancies: discrepancies as unknown as Prisma.InputJsonValue, ...(opts.noCanviarEstat ? {} : { estat }) },
  });
  if (!desat.count) {
    const actual = await prisma.diaDActa.findUnique({ where: { id: actaId }, select: { estat: true } });
    return { estat: actual?.estat ?? acta.estat, discrepancies: (anterior ?? discrepancies) as DiscrepanciesActa };
  }
  if (estat === "AMB_DISCREPANCIES" && !opts.noCanviarEstat) {
    const motius = [...validacio.errors, ...comparacions.flatMap((c) => c.problemes)].map((p) => `${p.id}: ${p.missatge}`).slice(0, 6);
    await creaIncidencia(
      eleccio,
      {
        clientId: `auto-acta-${actaId}`,
        codi: "INC-AUTO-01",
        ubicacio: { mesaId: acta.mesaId, colegiId: acta.mesa.colegiId, municipiIne: acta.mesa.municipiIne, comarcaCodi: acta.mesa.comarcaCodi, vegueriaCodi: acta.mesa.vegueriaCodi },
        descripcio: `Acta de la mesa ${codiMesa(acta.mesa)}: ${motius.join(" · ")}`,
        fase: "ACTES",
        creadaPerUserId: null,
        creadaPerPersonaId: null,
        prioritaria: acta.mesa.prioritaria,
      }
    ).catch((err) => logger.warn({ err: String(err) }, "[diad] No s'ha pogut crear la incidència automàtica"));
  }
  return { estat, discrepancies };
}

function vectorDb(r: { votants: number; nuls: number; blanc: number; linies: { candidaturaId: string; vots: number }[] }): number[] {
  return [r.votants, r.nuls, r.blanc, ...[...r.linies].sort((a, b) => a.candidaturaId.localeCompare(b.candidaturaId)).map((l) => l.vots)];
}

/** Llegeix una acta amb IA (cridat des de la cua). */
export async function llegeixActa(actaId: string): Promise<void> {
  const acta = await prisma.diaDActa.findUnique({ where: { id: actaId }, include: { mesa: true, fitxers: { orderBy: { createdAt: "asc" } } } });
  if (!acta || (acta.estat !== "PENDENT_IA" && acta.estat !== "PROCESSANT_IA")) return;
  const eleccio = await prisma.diaDEleccio.findUniqueOrThrow({ where: { id: acta.mesa.eleccioId } });
  const cands = candidaturesDeMesa(await prisma.diaDCandidatura.findMany({ where: { eleccioId: eleccio.id } }), acta.mesa.municipiIne);
  const fotos = acta.fitxers.filter((f) => !f.tipusDocument || f.tipusDocument === "ESCRUTINI").slice(0, 4);
  await prisma.diaDActa.update({ where: { id: actaId }, data: { estat: "PROCESSANT_IA", iaError: null } });
  const codi = codiMesa(acta.mesa);
  let extrets: ValorsExtretsIA | null = null;
  let proveidor: string | null = null;
  let model: string | null = null;
  let error: string | null = null;
  try {
    if (!fotos.length) throw new Error("L'acta no té cap foto");
    const imatges: LlmImage[] = [];
    for (const f of fotos) imatges.push({ base64: (await llegeixFitxer(f)).toString("base64"), mediaType: "image/jpeg" });
    try {
      const r = await llmComplete({
        system: SISTEMA_ACTA,
        prompt: promptActa(cands, codi),
        images: imatges,
        json: true,
        tier: "smart",
        maxTokens: 1500,
        feature: "diad-acta",
        allowExternal: eleccio.iaPermetExterna,
        timeoutMs: 180_000,
      });
      extrets = interpretaRespostaIA(r.data, cands);
      proveidor = r.provider;
      model = r.model;
      if (!extrets) throw new Error("Resposta de la IA no vàlida");
    } catch (errVisio) {
      // Pla B: OCR de text + LLM de text (sempre local si no es permet IA externa)
      const { ocrImageWithVision } = await import("./drive-ia");
      const textos: string[] = [];
      for (const f of fotos) textos.push(await ocrImageWithVision(await llegeixFitxer(f), "image/jpeg", "acta.jpg"));
      const text = textos.join("\n---\n").trim();
      if (text.length < 20) throw errVisio;
      const r = await llmComplete({ system: SISTEMA_ACTA, prompt: promptDesDeText(text, cands, codi), json: true, tier: "smart", maxTokens: 1500, feature: "diad-acta-ocr", allowExternal: eleccio.iaPermetExterna });
      extrets = interpretaRespostaIA(r.data, cands);
      proveidor = `${r.provider}+ocr`;
      model = r.model;
      if (!extrets) throw new Error("No s'ha pogut interpretar el text de l'acta");
    }
  } catch (err) {
    error = err instanceof Error ? err.message.slice(0, 500) : "Error de lectura";
  }

  if (!extrets) {
    // Mai es bloqueja el flux: l'acta queda per revisar a mà
    await prisma.diaDActa.updateMany({ where: { id: actaId, estat: "PROCESSANT_IA" }, data: { estat: "PENDENT_REVISIO", iaError: error, iaProveidor: proveidor, iaModel: model } });
    await audit({ userId: null, action: "DIAD_ACTA_IA", resource: "DiaDActa", resourceId: actaId, details: { mesaId: acta.mesaId, ok: false, error }, outcome: "FAILURE", severity: "WARN" });
    return;
  }
  await prisma.diaDActa.update({ where: { id: actaId }, data: { valorsExtrets: extrets as unknown as Prisma.InputJsonValue, iaProveidor: proveidor, iaModel: model, iaError: null } });
  const valors = valorsActaDeIA(extrets);
  // Recompte ACTA_IA (només si les xifres bàsiques s'han llegit)
  if (valors.votants != null && valors.nuls != null && valors.blanc != null) {
    await desaRecompte(
      acta.mesaId,
      "ACTA_IA",
      {
        electors: valors.electors,
        certificacions: valors.certificacions,
        votants: valors.votants,
        nuls: valors.nuls,
        blanc: valors.blanc,
        valids: valors.valids,
        linies: valors.linies.filter((l): l is { candidaturaId: string; sigles: string | null | undefined; vots: number } => !!l.candidaturaId && l.vots != null).map((l) => ({ candidaturaId: l.candidaturaId, vots: l.vots })),
      },
      {},
      actaId
    );
  }
  // Si mentre la IA llegia algú l'ha validada o rebutjada, no se'n canvia l'estat ni les discrepàncies
  const { estat } = await analitzaActa(actaId, valors, { nomesSiEstat: "PROCESSANT_IA" });
  await audit({ userId: null, action: "DIAD_ACTA_IA", resource: "DiaDActa", resourceId: actaId, details: { mesaId: acta.mesaId, ok: true, estat, proveidor, model } });
}
