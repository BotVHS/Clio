/**
 * «Corregir i identificar parlants amb Qwen» de la transcripció pròpia d'un
 * vídeo del Parlament. NOMÉS servidor. Part pura (trossos, prompt, fusió,
 * aplicació i versions): lib/parlament-transcripcio-revisio-core.ts.
 *
 *   PENDENT → EN_CURS (tros a tros amb Qwen a RunPod, lib/runpod-llm.ts xatRunpod)
 *   → PROPOSTA (per previsualitzar i aplicar a la sessió) o, en bloc amb
 *   «aplica automàticament», → APLICADA (versió nova). ERROR / CANCELLAT.
 *
 * La transcripció crua de WhisperX (`transcripcio`) no es toca mai; cada
 * aplicació crea una ParlamentTranscripcioIaVersio i passa a ser la vigent
 * (`revisio`), que és la que fan servir el visor i el cercador.
 *
 * Variables d'entorn: les del model propi (RUNPOD_DECRETS_ENDPOINT_ID,
 * RUNPOD_DECRETS_API_KEY o RUNPOD_API_KEY, RUNPOD_DECRETS_MODEL; o, amb
 * PARLAMENT_REVISIO_ENDPOINT=RUNPOD_QUALITAT, les RUNPOD_PERFILS_*) i les de
 * configRevisio() (PARLAMENT_REVISIO_*).
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { runpodLlmConfig, xatRunpod, type RunpodLlmConfig } from "./runpod-llm";
import { asseguraConfiguracioSistema, CLAUS_SISTEMA, valorSistema } from "./configuracio-sistema";
import { motiuSenseServeiLocal } from "./servei-local";
import { ambitVideo, llegeixAtribucio, type AmbitCampanya, type TranscripcioIa } from "./parlament-transcripcio-ia-core";
import {
  aplicaProposta,
  configRevisio,
  diffParaules,
  esEndpointRevisio,
  type EndpointRevisio,
  esRevisioActiva,
  llegeixProposta,
  llegeixRevisio,
  revisaAmbModel,
  RevisioCancellada,
  seguentVersio,
  type ContextRevisio,
  type PropostaRevisio,
  type TrosDiff,
} from "./parlament-transcripcio-revisio-core";
import { contextSessio } from "./parlament-transcripcio-ia";

// ─── Configuració ─────────────────────────────────────────────────────────────

/** Model de la correcció: el triat a Admin → Sistema o, si no, PARLAMENT_REVISIO_ENDPOINT. */
export function endpointRevisio(): EndpointRevisio {
  const desat = valorSistema(CLAUS_SISTEMA.REVISIO);
  return esEndpointRevisio(desat) ? desat : configRevisio().endpoint;
}

export function qwenConfig(): RunpodLlmConfig | null {
  return runpodLlmConfig(endpointRevisio());
}

export function motiuSenseQwen(): string | null {
  if (qwenConfig()) return null;
  const endpoint = endpointRevisio();
  if (endpoint === "LOCAL") return `El servidor local no està configurat: ${motiuSenseServeiLocal() ?? "falten SERVEI_LOCAL_URL i SERVEI_LOCAL_API_KEY"}`;
  return endpoint === "RUNPOD_QUALITAT"
    ? "Qwen no està configurat: falten RUNPOD_PERFILS_ENDPOINT_ID i RUNPOD_PERFILS_API_KEY (o RUNPOD_DECRETS_API_KEY / RUNPOD_API_KEY)"
    : "Qwen no està configurat: falten RUNPOD_DECRETS_ENDPOINT_ID i RUNPOD_DECRETS_API_KEY (o RUNPOD_API_KEY)";
}

const BLOQUEIG_MS = 15 * 60_000;

// ─── Cua (en memòria, amb bloqueig a la BD) ───────────────────────────────────

type EstatCua = { pendents: string[]; enCurs: Set<string>; controls: Map<string, AbortController> };
const G = globalThis as unknown as { __parlamentRevisioCua?: EstatCua };
const cua: EstatCua = (G.__parlamentRevisioCua ??= { pendents: [], enCurs: new Set(), controls: new Map() });

function bombeja(): void {
  const max = configRevisio().concurrencia;
  while (cua.enCurs.size < max && cua.pendents.length) {
    const id = cua.pendents.shift()!;
    if (cua.enCurs.has(id)) continue;
    cua.enCurs.add(id);
    processaRevisio(id)
      .catch((err) => logger.error({ err, id }, "[parlament-revisio] Error inesperat"))
      .finally(() => {
        cua.enCurs.delete(id);
        bombeja();
      });
  }
}

function posaACua(id: string): void {
  if (!cua.pendents.includes(id) && !cua.enCurs.has(id)) cua.pendents.push(id);
  bombeja();
}

/** Encua la revisió d'una transcripció completada. `auto`: aplica la proposta en acabar. */
export async function encuaRevisio(id: string, opts: { auto?: boolean; disparadaPer?: string | null } = {}): Promise<boolean> {
  const t = await prisma.parlamentTranscripcioIa.findUnique({ where: { id }, select: { estat: true, revisioEstat: true, transcripcio: true } });
  if (!t || t.estat !== "COMPLETAT" || !t.transcripcio) return false;
  if (esRevisioActiva(t.revisioEstat)) {
    posaACua(id);
    return true;
  }
  await prisma.parlamentTranscripcioIa.update({
    where: { id },
    data: { revisioEstat: "PENDENT", revisioProgres: 0, revisioFase: null, revisioError: null, revisioAuto: !!opts.auto, revisioDisparadaPer: opts.disparadaPer ?? null },
  });
  posaACua(id);
  return true;
}

/** Torna a encuar les revisions a mitges que no s'estan processant en aquest procés. */
export async function reprenRevisions(espaiId?: string): Promise<number> {
  const rows = await prisma.parlamentTranscripcioIa.findMany({
    where: { revisioEstat: { in: ["PENDENT", "EN_CURS"] }, ...(espaiId ? { espaiId } : {}), OR: [{ revisioBloquejatFins: null }, { revisioBloquejatFins: { lt: new Date() } }] },
    select: { id: true },
    orderBy: { updatedAt: "asc" },
  });
  rows.forEach((r) => posaACua(r.id));
  return rows.length;
}

export async function cancellaRevisio(id: string): Promise<boolean> {
  const r = await prisma.parlamentTranscripcioIa.updateMany({ where: { id, revisioEstat: { in: ["PENDENT", "EN_CURS"] } }, data: { revisioEstat: "CANCELLAT", revisioFase: null } });
  cua.controls.get(id)?.abort();
  cua.pendents = cua.pendents.filter((x) => x !== id);
  return r.count > 0;
}

// ─── Context de la sessió per al prompt ───────────────────────────────────────

async function contextRevisio(espaiId: string, sessioId: string | null, atribucio: ContextRevisio["atribucio"]): Promise<ContextRevisio> {
  const ctx = await contextSessio(sessioId, espaiId);
  const s = sessioId
    ? await prisma.parlamentSessio.findUnique({ where: { id: sessioId }, select: { organNom: true, data: true, legislatura: true, punts: { select: { titol: true, ordre: true }, orderBy: { ordre: "asc" } } } })
    : null;
  const dips = s
    ? await prisma.parlamentDiputat.findMany({ where: { espaiId, legislatura: s.legislatura }, select: { codi: true, carrecGrup: true, grup: { select: { sigles: true, nom: true } } } })
    : [];
  const perCodi = new Map(dips.map((d) => [d.codi, d]));
  return {
    organ: s?.organNom ?? "Parlament de Catalunya",
    data: s ? s.data.toISOString().slice(0, 10) : "",
    presidencia: ctx.presidencia,
    persones: ctx.persones.map((p) => {
      const d = perCodi.get(p.codi);
      return { codi: p.codi, nom: p.nomComplet, grup: d?.grup ? d.grup.sigles ?? d.grup.nom : null, carrec: d?.carrecGrup ?? null };
    }),
    ordreDia: (s?.punts ?? []).map((p) => p.titol),
    atribucio,
    tornsOficials: new Map(ctx.torns.map((t) => [t.id, { orador: t.nom ?? t.orador, text: t.text }])),
  };
}

// ─── Procés ───────────────────────────────────────────────────────────────────

async function processaRevisio(id: string): Promise<void> {
  const ara = new Date();
  const presa = await prisma.parlamentTranscripcioIa.updateMany({
    where: { id, revisioEstat: { in: ["PENDENT", "EN_CURS"] }, OR: [{ revisioBloquejatFins: null }, { revisioBloquejatFins: { lt: ara } }] },
    data: { revisioBloquejatFins: new Date(ara.getTime() + BLOQUEIG_MS) },
  });
  if (!presa.count) return;
  const ctrl = new AbortController();
  cua.controls.set(id, ctrl);
  const cfg = configRevisio();
  try {
    await asseguraConfiguracioSistema();
    const qwen = qwenConfig();
    if (!qwen) throw new Error(motiuSenseQwen() ?? "Qwen no està configurat");
    const t = await prisma.parlamentTranscripcioIa.findUniqueOrThrow({
      where: { id },
      select: { espaiId: true, transcripcio: true, atribucio: true, revisioAuto: true, revisioDisparadaPer: true, video: { select: { sessioId: true } } },
    });
    const crua = t.transcripcio as unknown as TranscripcioIa | null;
    if (!crua || !Array.isArray(crua.segments) || !crua.segments.length) throw new Error("La transcripció és buida");
    await prisma.parlamentTranscripcioIa.update({ where: { id }, data: { revisioEstat: "EN_CURS", revisioProgres: 1, revisioFase: "Preparant el context de la sessió", revisioError: null } });
    const ctx = await contextRevisio(t.espaiId, t.video.sessioId, llegeixAtribucio(t.atribucio));
    const proposta = await revisaAmbModel(crua, ctx, {
      cfg,
      model: qwen.model,
      crida: async (system, user) =>
        (
          await xatRunpod(
            qwen,
            { messages: [{ role: "system", content: system }, { role: "user", content: user }], maxTokens: cfg.maxTokens, temperature: 0.1, json: true },
            { timeoutMs: cfg.timeoutMin * 60_000, signal: ctrl.signal }
          )
        ).content,
      onProgres: (fets, total) =>
        prisma.parlamentTranscripcioIa
          .update({ where: { id }, data: { revisioProgres: Math.max(2, Math.round((fets / Math.max(1, total)) * 95)), revisioFase: `Tros ${fets} de ${total}`, revisioBloquejatFins: new Date(Date.now() + BLOQUEIG_MS) } })
          .catch(() => null),
      cancel: async () => ctrl.signal.aborted || (await prisma.parlamentTranscripcioIa.findUnique({ where: { id }, select: { revisioEstat: true } }))?.revisioEstat !== "EN_CURS",
    });
    const ok = await prisma.parlamentTranscripcioIa.updateMany({
      where: { id, revisioEstat: "EN_CURS" },
      data: {
        revisioEstat: "PROPOSTA", revisioProgres: 100, revisioFase: null,
        revisioProposta: proposta as unknown as Prisma.InputJsonValue, revisioAt: new Date(),
        revisioError: proposta.avisos.length ? proposta.avisos.join(" · ").slice(0, 1000) : null,
      },
    });
    if (ok.count && t.revisioAuto) await aplicaRevisio(id, { per: t.revisioDisparadaPer, motiu: "Revisió automàtica amb Qwen" });
  } catch (err) {
    if (err instanceof RevisioCancellada || ctrl.signal.aborted) return;
    const missatge = err instanceof Error ? err.message : String(err);
    logger.warn({ err: missatge, id }, "[parlament-revisio] Error revisant la transcripció");
    await prisma.parlamentTranscripcioIa.updateMany({ where: { id, revisioEstat: { in: ["PENDENT", "EN_CURS"] } }, data: { revisioEstat: "ERROR", revisioError: missatge.slice(0, 1000), revisioFase: null } });
  } finally {
    if (cua.controls.get(id) === ctrl) cua.controls.delete(id);
    await prisma.parlamentTranscripcioIa.update({ where: { id }, data: { revisioBloquejatFins: null } }).catch(() => null);
    // La revisió ha acabat (o ha fallat): l'anàlisi IA automàtica de la sessió ja pot continuar
    await import("./parlament-plens-ia-worker")
      .then((m) => m.despresDeTranscripcio(id))
      .catch((err) => logger.warn({ err: String(err), id }, "[parlament-revisio] No s'ha pogut avaluar l'anàlisi IA de la sessió"));
  }
}

// ─── Proposta: previsualització, aplicació, versions ──────────────────────────

export interface PrevisualitzacioDTO {
  transcripcioId: string;
  model: string;
  creadaAt: string;
  trossos: number;
  trossosFallits: number;
  rebutjades: number;
  avisos: string[];
  canvis: Array<{ i: number; inici: number; speaker: string | null; abans: string; despres: string; diff: TrosDiff[] }>;
  parlants: Array<{ speaker: string; abans: string | null; despres: string | null; codi: string | null; confianca: number; motiu: string | null }>;
  segmentsParlant: number;
}

export async function previsualitzacio(id: string): Promise<PrevisualitzacioDTO | null> {
  const t = await prisma.parlamentTranscripcioIa.findUnique({ where: { id }, select: { revisioProposta: true, transcripcio: true } });
  const p = llegeixProposta(t?.revisioProposta);
  const crua = t?.transcripcio as unknown as TranscripcioIa | null;
  if (!p || !crua) return null;
  return {
    transcripcioId: id,
    model: p.model,
    creadaAt: p.creadaAt,
    trossos: p.trossos,
    trossosFallits: p.trossosFallits,
    rebutjades: p.rebutjades,
    avisos: p.avisos,
    canvis: p.canvis.map((c) => ({ i: c.i, inici: crua.segments[c.i]?.start ?? 0, speaker: crua.segments[c.i]?.speaker ?? null, abans: c.abans, despres: c.despres, diff: diffParaules(c.abans, c.despres) })),
    parlants: Object.entries(p.parlants).map(([speaker, x]) => ({ speaker, abans: x.abans, despres: x.nom, codi: x.codi, confianca: x.confianca, motiu: x.motiu })),
    segmentsParlant: Object.keys(p.segmentsParlant).length,
  };
}

/** Aplica la proposta (o la part acceptada) com a versió nova; la crua es conserva. */
export async function aplicaRevisio(id: string, opts: { per?: string | null; canvis?: number[] | null; parlants?: string[] | null; motiu?: string | null } = {}): Promise<{ versio: number } | null> {
  return prisma.$transaction(async (tx) => {
    const t = await tx.parlamentTranscripcioIa.findUnique({ where: { id }, select: { transcripcio: true, revisioProposta: true, versions: { select: { versio: true } } } });
    const p = llegeixProposta(t?.revisioProposta);
    const crua = t?.transcripcio as unknown as TranscripcioIa | null;
    if (!t || !p || !crua) return null;
    const versio = seguentVersio(t.versions.map((v) => v.versio));
    const rev = aplicaProposta(crua, p, { versio, aplicadaPer: opts.per ?? null, canvis: opts.canvis ?? null, parlants: opts.parlants ?? null });
    await tx.parlamentTranscripcioIaVersio.create({
      data: {
        transcripcioIaId: id, versio, origen: "WHISPERX_QWEN",
        transcripcio: rev.transcripcio as unknown as Prisma.InputJsonValue,
        parlants: rev.parlants as unknown as Prisma.InputJsonValue,
        segmentsParlant: rev.segmentsParlant as unknown as Prisma.InputJsonValue,
        model: rev.model, resum: rev.resum as unknown as Prisma.InputJsonValue, creatPer: opts.per ?? null, motiu: opts.motiu ?? null,
      },
    });
    await tx.parlamentTranscripcioIa.update({
      where: { id },
      data: { revisio: rev as unknown as Prisma.InputJsonValue, revisioVersio: versio, revisioEstat: "APLICADA", revisioProposta: Prisma.DbNull, revisioAt: new Date() },
    });
    return { versio };
  }, { timeout: 30_000 });
}

export async function descartaProposta(id: string): Promise<boolean> {
  const t = await prisma.parlamentTranscripcioIa.findUnique({ where: { id }, select: { revisioVersio: true, revisioEstat: true } });
  if (!t || t.revisioEstat !== "PROPOSTA") return false;
  await prisma.parlamentTranscripcioIa.update({ where: { id }, data: { revisioProposta: Prisma.DbNull, revisioEstat: t.revisioVersio > 0 ? "APLICADA" : null, revisioError: null } });
  return true;
}

/** Fa vigent una versió anterior (0 = la transcripció crua de WhisperX). */
export async function restauraVersio(id: string, versio: number): Promise<boolean> {
  if (versio === 0) {
    const r = await prisma.parlamentTranscripcioIa.updateMany({ where: { id }, data: { revisio: Prisma.DbNull, revisioVersio: 0, revisioEstat: null } });
    return r.count > 0;
  }
  const v = await prisma.parlamentTranscripcioIaVersio.findUnique({ where: { transcripcioIaId_versio: { transcripcioIaId: id, versio } } });
  if (!v) return false;
  const rev = llegeixRevisio({ versio: v.versio, model: v.model ?? "", aplicadaAt: v.createdAt.toISOString(), aplicadaPer: v.creatPer, transcripcio: v.transcripcio, parlants: v.parlants ?? {}, segmentsParlant: v.segmentsParlant ?? {}, resum: v.resum ?? undefined });
  if (!rev) return false;
  await prisma.parlamentTranscripcioIa.update({ where: { id }, data: { revisio: rev as unknown as Prisma.InputJsonValue, revisioVersio: versio, revisioEstat: "APLICADA" } });
  return true;
}

// ─── En bloc ──────────────────────────────────────────────────────────────────

/**
 * «Corregir i identificar parlants amb Qwen» en bloc: transcripcions completades
 * de l'àmbit encara sense revisar (o totes amb `refes`), del més nou al més antic.
 */
export async function encuaRevisionsLot(espaiId: string, opts: { ambit?: AmbitCampanya | null; auto?: boolean; refes?: boolean; disparadaPer?: string | null; max?: number }): Promise<{ encuats: number }> {
  const rows = await prisma.parlamentTranscripcioIa.findMany({
    where: { espaiId, estat: "COMPLETAT", ...(opts.refes ? {} : { revisioVersio: 0 }), NOT: { revisioEstat: { in: ["PENDENT", "EN_CURS", ...(opts.refes ? [] : ["PROPOSTA"])] } } },
    select: { id: true, video: { select: { data: true, agrupacio: true, organNom: true, sessio: { select: { organCodi: true } } } } },
  });
  const triats = rows
    .filter((r) => !opts.ambit || ambitVideo({ organCodi: r.video.sessio?.organCodi ?? null, agrupacio: r.video.agrupacio, organNom: r.video.organNom }) === opts.ambit)
    .sort((a, b) => b.video.data.getTime() - a.video.data.getTime())
    .slice(0, opts.max ?? 1000);
  let encuats = 0;
  for (const r of triats) if (await encuaRevisio(r.id, { auto: opts.auto ?? true, disparadaPer: opts.disparadaPer })) encuats++;
  return { encuats };
}

export async function resumRevisions(espaiId: string): Promise<{ disponible: boolean; motiu: string | null; model: string | null; pendents: number; enCurs: number; propostes: number; aplicades: number; errors: number; senseRevisar: number }> {
  const rows = await prisma.parlamentTranscripcioIa.groupBy({ by: ["revisioEstat"], where: { espaiId, estat: "COMPLETAT" }, _count: { _all: true } });
  const n = (e: string | null) => rows.find((r) => r.revisioEstat === e)?._count._all ?? 0;
  const motiu = motiuSenseQwen();
  return {
    disponible: !motiu,
    motiu,
    model: qwenConfig()?.model ?? null,
    pendents: n("PENDENT"),
    enCurs: n("EN_CURS"),
    propostes: n("PROPOSTA"),
    aplicades: n("APLICADA"),
    errors: n("ERROR"),
    senseRevisar: n(null) + n("CANCELLAT") + n("ERROR"),
  };
}

export type { PropostaRevisio };
