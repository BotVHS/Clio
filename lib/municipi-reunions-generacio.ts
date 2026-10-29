/**
 * Reunions — generació de l'anàlisi prèvia i de les conclusions amb la IA de
 * Clio, i desament d'informes (també els que arriben per MCP). NOMÉS servidor.
 *
 * Cua en memòria (poques generacions, interactives): l'estat i la fase es desen
 * a MunicipiReunio i el client fa polling. Les conclusions es fan en 3 passos:
 * extracció d'afirmacions, cerca d'antecedents (sense LLM) i informe.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { safeParseJson } from "./llm";
import { decretsLLM, decretsLLMXat, pressupostCaracters, proveidorDecrets } from "./runpod-llm";
import { preferenciaIaEspai } from "./municipi-ia-config";
import { calcularEstadistiques } from "./municipi-reunions";
import {
  netejarRefsReunio,
  normalitzarConclusionsReunio,
  normalitzarExtraccio,
  normalitzarPrevia,
  SYSTEM_CONCLUSIONS_REUNIO,
  SYSTEM_EXTRACCIO_REUNIO,
  SYSTEM_PREVIA_REUNIO,
  type AnalisiPrevia,
  type ConclusionsReunio,
} from "./municipi-reunions-ia";
import { construirDossierReunio, dossierReunioPerModel, idsDossierReunio, teMaterialConclusions, type AccesDossierReunio, type DossierReunio } from "./municipi-reunions-dossier";
import { ReunioError } from "./municipi-reunions-server";
import type { PleTranscripcio } from "./municipi-plens";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const enCurs = new Set<string>();
const clau = (reunioId: string, tipus: "PREVIA" | "CONCLUSIONS") => `${tipus}:${reunioId}`;

/** Proveïdor que es farà servir (per avisar si és extern en una reunió restringida). */
export async function proveidorReunions(espaiId: string): Promise<{ id: string; model: string; extern: boolean } | null> {
  const prov = proveidorDecrets(await preferenciaIaEspai(espaiId, "REUNIONS"), "REUNIONS");
  if (!prov) return null;
  return { id: prov.id, model: prov.model, extern: prov.id === "ANTHROPIC" || prov.id === "DEEPSEEK" };
}

async function estat(reunioId: string, tipus: "PREVIA" | "CONCLUSIONS", data: { estat?: string | null; error?: string | null; fase?: string | null }) {
  const d: Prisma.MunicipiReunioUpdateInput =
    tipus === "PREVIA"
      ? { ...(data.estat !== undefined ? { analisiEstat: data.estat } : {}), ...(data.error !== undefined ? { analisiError: data.error } : {}), ...(data.fase !== undefined ? { analisiFase: data.fase } : {}) }
      : { ...(data.estat !== undefined ? { conclusionsEstat: data.estat } : {}), ...(data.error !== undefined ? { conclusionsError: data.error } : {}), ...(data.fase !== undefined ? { conclusionsFase: data.fase } : {}) };
  await prisma.municipiReunio.update({ where: { id: reunioId }, data: d }).catch(() => null);
}

/** Inicia la generació en segon pla. Llança ReunioError si no es pot començar. */
export async function iniciarGeneracio(espaiId: string, reunioId: string, tipus: "PREVIA" | "CONCLUSIONS", autorId: string, acces: AccesDossierReunio): Promise<"PROCESSANT"> {
  const prov = await proveidorReunions(espaiId);
  if (!prov) throw new ReunioError("No hi ha cap model d'IA configurat (Configuració → Model d'IA)");
  if (enCurs.has(clau(reunioId, tipus))) return "PROCESSANT";
  if (tipus === "CONCLUSIONS") {
    const [grav, resultat, r] = await Promise.all([
      prisma.municipiReunioGravacio.findUnique({ where: { reunioId }, select: { estat: true } }),
      prisma.municipiReunioRecurs.count({ where: { reunioId, fase: "RESULTAT", incloure: true } }),
      prisma.municipiReunio.findUnique({ where: { id: reunioId }, select: { notesResultat: true } }),
    ]);
    if (grav?.estat !== "COMPLETAT" && !resultat && !r?.notesResultat?.trim()) {
      throw new ReunioError("Per generar les conclusions cal la transcripció, una acta o les notes de la reunió");
    }
  }
  enCurs.add(clau(reunioId, tipus));
  await estat(reunioId, tipus, { estat: "PROCESSANT", error: null, fase: "Preparant el dossier" });
  void (tipus === "PREVIA" ? generarPrevia(espaiId, reunioId, autorId, acces) : generarConclusions(espaiId, reunioId, autorId, acces)).finally(() => enCurs.delete(clau(reunioId, tipus)));
  return "PROCESSANT";
}

async function cridaJSON<T>(
  espaiId: string,
  system: string,
  user: string,
  normalitza: (raw: unknown) => { valor: T | null; errors: string[] },
  opts: { maxTokens: number; fase: (f: string) => Promise<void> }
): Promise<{ valor: T; errors: string[]; model: string }> {
  const preferit = await preferenciaIaEspai(espaiId, "REUNIONS");
  let r = await decretsLLM(system, user, { json: true, maxTokens: opts.maxTokens, temperature: 0.3, preferit, us: "REUNIONS", timeoutMs: 25 * 60_000, interactiu: true });
  let n = normalitza(safeParseJson(r.text));
  if (!n.valor) {
    await opts.fase("Corregint el format de la resposta");
    r = await decretsLLMXat(
      system,
      [
        { role: "user", content: user },
        { role: "assistant", content: r.text.slice(0, 60_000) },
        { role: "user", content: `La resposta no és un JSON vàlid de l'esquema (${n.errors.slice(0, 8).join("; ")}). Torna-la a enviar COMPLETA i només en JSON.` },
      ],
      { json: true, maxTokens: opts.maxTokens, temperature: 0, preferit, us: "REUNIONS", timeoutMs: 15 * 60_000, interactiu: true }
    );
    n = normalitza(safeParseJson(r.text));
  }
  if (!n.valor) throw new Error(`La IA no ha retornat un JSON vàlid: ${n.errors.slice(0, 3).join("; ")}`);
  return { valor: n.valor, errors: n.errors, model: r.model };
}

async function pressupost(espaiId: string, maxSortida: number): Promise<{ max: number; model: string }> {
  const prov = proveidorDecrets(await preferenciaIaEspai(espaiId, "REUNIONS"), "REUNIONS");
  if (!prov) throw new Error("Cap model d'IA configurat");
  return { max: Math.min(600_000, pressupostCaracters(prov.id, maxSortida)), model: prov.model };
}

async function generarPrevia(espaiId: string, reunioId: string, autorId: string, acces: AccesDossierReunio): Promise<void> {
  const fase = (f: string) => estat(reunioId, "PREVIA", { fase: f });
  try {
    const dossier = await construirDossierReunio(espaiId, reunioId, "PREVIA", acces);
    if (!dossier) return;
    const p = await pressupost(espaiId, 16_000);
    await fase(`Analitzant amb ${p.model}`);
    const user = `DOSSIER DE LA REUNIÓ (JSON):\n${dossierReunioPerModel(dossier, p.max)}\n\nRetorna NOMÉS l'anàlisi prèvia en JSON (versio: 1).`;
    const r = await cridaJSON(espaiId, SYSTEM_PREVIA_REUNIO, user, (raw) => { const x = normalitzarPrevia(raw); return { valor: x.previa, errors: x.errors }; }, { maxTokens: 16_000, fase });
    await fase("Validant i desant");
    await desarInformeReunio({ reunioId, tipus: "PREVIA", contingut: r.valor, origen: "APP", model: r.model, autorId, errors: r.errors, dossier });
    await estat(reunioId, "PREVIA", { estat: "COMPLETAT", error: null, fase: null });
  } catch (err) {
    logger.warn({ err: errorText(err), reunioId }, "[reunions] la generació de l'anàlisi prèvia ha fallat");
    await estat(reunioId, "PREVIA", { estat: "ERROR", error: errorText(err).slice(0, 500), fase: null });
  }
}

async function generarConclusions(espaiId: string, reunioId: string, autorId: string, acces: AccesDossierReunio): Promise<void> {
  const fase = (f: string) => estat(reunioId, "CONCLUSIONS", { fase: f });
  try {
    let dossier = await construirDossierReunio(espaiId, reunioId, "CONCLUSIONS", acces);
    if (!dossier) return;
    if (!teMaterialConclusions(dossier)) throw new Error("Cal la transcripció, una acta o les notes de la reunió");
    // Pas 1: afirmacions verificables
    let extraccio = null;
    if (dossier.transcripcio?.linies.length && dossier.participants.some((p) => p.tipus === "REGIDOR")) {
      await fase("Pas 1/3 · Extraient les afirmacions dels participants");
      const p1 = await pressupost(espaiId, 6_000);
      const user1 = `PARTICIPANTS:\n${JSON.stringify(dossier.participants)}\n\nTEMES:\n${JSON.stringify(dossier.reunio.temes)}\n\nTRANSCRIPCIÓ:\n${dossier.transcripcio.linies.join("\n").slice(0, Math.max(50_000, p1.max - 20_000))}`;
      try {
        const r1 = await cridaJSON(espaiId, SYSTEM_EXTRACCIO_REUNIO, user1, (raw) => ({ valor: normalitzarExtraccio(raw), errors: [] }), { maxTokens: 6_000, fase });
        extraccio = r1.valor;
      } catch (e) {
        logger.warn({ err: errorText(e), reunioId }, "[reunions] extracció d'afirmacions fallida; es continua sense antecedents");
      }
      // Pas 2: antecedents (sense LLM)
      if (extraccio?.afirmacions.length) {
        await fase(`Pas 2/3 · Cercant antecedents de ${extraccio.afirmacions.length} afirmacions`);
        dossier = (await construirDossierReunio(espaiId, reunioId, "CONCLUSIONS", acces, { extraccio })) ?? dossier;
      }
    }
    // Pas 3: informe
    const p = await pressupost(espaiId, 16_000);
    await fase(`Pas 3/3 · Redactant les conclusions amb ${p.model}`);
    const user = `DOSSIER DE LA REUNIÓ (JSON):\n${dossierReunioPerModel(dossier, p.max)}\n\nRetorna NOMÉS les conclusions en JSON (versio: 1).`;
    const r = await cridaJSON(espaiId, SYSTEM_CONCLUSIONS_REUNIO, user, (raw) => { const x = normalitzarConclusionsReunio(raw); return { valor: x.conclusions, errors: x.errors }; }, { maxTokens: 16_000, fase });
    await fase("Validant i desant");
    await desarInformeReunio({ reunioId, tipus: "CONCLUSIONS", contingut: r.valor, origen: "APP", model: r.model, autorId, errors: r.errors, dossier });
    await estat(reunioId, "CONCLUSIONS", { estat: "COMPLETAT", error: null, fase: null });
  } catch (err) {
    logger.warn({ err: errorText(err), reunioId }, "[reunions] la generació de les conclusions ha fallat");
    await estat(reunioId, "CONCLUSIONS", { estat: "ERROR", error: errorText(err).slice(0, 500), fase: null });
  }
}

/**
 * Desa una versió d'informe (APP o MCP). Neteja els ids inventats i, a les
 * conclusions, congela les estadístiques de Clio i la versió de la transcripció.
 */
export async function desarInformeReunio(opts: {
  reunioId: string;
  tipus: "PREVIA" | "CONCLUSIONS";
  contingut: AnalisiPrevia | ConclusionsReunio;
  origen: "APP" | "MCP";
  model: string | null;
  autorId: string | null;
  errors: string[];
  dossier: DossierReunio;
}): Promise<{ id: string; avisos: string[] }> {
  const ids = idsDossierReunio(opts.dossier);
  const { informe, avisos } = netejarRefsReunio(opts.contingut, ids);
  let calculat: unknown = null;
  let versioTranscripcio: number | null = null;
  if (opts.tipus === "CONCLUSIONS") {
    const [g, ps] = await Promise.all([
      prisma.municipiReunioGravacio.findUnique({ where: { reunioId: opts.reunioId }, select: { estat: true, versio: true, transcripcio: true, parlantsParticipants: true, segmentsParticipants: true } }),
      prisma.municipiReunioParticipant.findMany({ where: { reunioId: opts.reunioId }, select: { id: true, grupParlantsId: true } }),
    ]);
    if (g?.estat === "COMPLETAT") {
      calculat = calcularEstadistiques(g.transcripcio as PleTranscripcio | null, g.parlantsParticipants, g.segmentsParticipants, ps);
      versioTranscripcio = g.versio;
    }
  }
  const totsAvisos = [...opts.errors, ...avisos.map((a) => a.missatge)];
  const desat = await prisma.municipiReunioInforme.create({
    data: {
      reunioId: opts.reunioId,
      tipus: opts.tipus,
      contingut: informe as unknown as Prisma.InputJsonValue,
      origen: opts.origen,
      model: opts.model,
      autorId: opts.autorId,
      avisos: totsAvisos.slice(0, 200) as unknown as Prisma.InputJsonValue,
      fonts: opts.dossier.fonts as unknown as Prisma.InputJsonValue,
      ...(calculat ? { calculat: calculat as Prisma.InputJsonValue } : {}),
      ...(opts.tipus === "CONCLUSIONS" ? { previaId: opts.dossier.previa?.previaId ?? null, versioTranscripcio } : {}),
    },
    select: { id: true },
  });
  return { id: desat.id, avisos: totsAvisos };
}

/** Versió d'un informe (la darrera si no es dona id). */
export async function llegirInforme(reunioId: string, tipus: "PREVIA" | "CONCLUSIONS", versioId?: string | null) {
  const inf = await prisma.municipiReunioInforme.findFirst({
    where: { reunioId, tipus, ...(versioId ? { id: versioId } : {}) },
    orderBy: { createdAt: "desc" },
    select: { id: true, contingut: true, origen: true, model: true, avisos: true, calculat: true, fonts: true, previaId: true, versioTranscripcio: true, verificacions: true, createdAt: true },
  });
  if (!inf) return null;
  return { ...inf, createdAt: inf.createdAt.toISOString() };
}

/** En reiniciar Clio, les generacions a mitges queden en error. */
export async function netejarInformesOrfesReunions(): Promise<void> {
  const missatge = "Clio s'ha reiniciat durant la generació: torna-la a llançar";
  await prisma.municipiReunio.updateMany({ where: { analisiEstat: { in: ["PENDENT", "PROCESSANT"] } }, data: { analisiEstat: "ERROR", analisiError: missatge, analisiFase: null } }).catch(() => null);
  await prisma.municipiReunio.updateMany({ where: { conclusionsEstat: { in: ["PENDENT", "PROCESSANT"] } }, data: { conclusionsEstat: "ERROR", conclusionsError: missatge, conclusionsFase: null } }).catch(() => null);
}
