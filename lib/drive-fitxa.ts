/**
 * Fitxa IA d'un document del Drive (NOMÉS servidor).
 *
 * Després del resum IA (lib/drive-ia.ts → processNodeUnlimited) es fa UNA sola
 * crida LLM (Anthropic si hi ha ANTHROPIC_API_KEY, si no Ollama) que retorna
 * tipus de document, autor o grup, data, 3 punts clau i entitats (persones,
 * organitzacions i municipis). Els municipis es busquen a Municipi +
 * MunicipiSinonim i les persones a ParlamentPerson per text normalitzat (sense
 * LLM). Tot es desa a DriveNode.fitxaIA; la UI (DriveFitxaCard) mostra les
 * coincidències amb botons "Vincular" que creen un DriveEnllac MUNICIPI.
 *
 * Desactivable amb DRIVE_FITXA_IA=0.
 *
 * També exporta `postProcessDriveIA`, el ganxo únic cridat al final del
 * processament IA: fitxa + vigilàncies (lib/drive-vigilancies.ts).
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import {
  FITXA_VERSIO,
  buildFitxaPrompt,
  buildMunicipiIndex,
  matchMunicipis,
  matchPersones,
  parseFitxaResponse,
  type FitxaExtreta,
  type FitxaIA,
} from "./drive-fitxa-core";
import { checkVigilanciesForNode } from "./drive-vigilancies";

const FITXA_MAX_CHARS = Number(process.env.DRIVE_FITXA_MAX_CHARS) || 6000;

export function isFitxaEnabled(): boolean {
  const f = process.env.DRIVE_FITXA_IA;
  return !(f === "0" || f === "false");
}

/** Crida LLM única. Retorna el text brut i el model usat. */
async function callLLM(prompt: string, allowExternal = true): Promise<{ raw: string | null; model: string }> {
  // Etiquetes CONFIDENCIAL/SECRET: el text no surt del servidor (només Ollama)
  if (process.env.ANTHROPIC_API_KEY && allowExternal) {
    const model = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6";
    try {
      const Anthropic = (await import("@anthropic-ai/sdk")).default;
      const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
      const msg = await client.messages.create({
        model,
        max_tokens: 1024,
        messages: [{ role: "user", content: prompt }],
      });
      const block = msg.content[0];
      return { raw: block && block.type === "text" ? block.text : null, model };
    } catch (err) {
      logger.warn({ err: String(err) }, "[drive-fitxa] Error Anthropic");
      return { raw: null, model };
    }
  }
  // Import dinàmic: lib/drive-ia importa aquest fitxer (evita el cicle en carregar)
  const { ollamaGenerate, OLLAMA_TEXT_MODEL } = await import("./drive-ia");
  return { raw: await ollamaGenerate(OLLAMA_TEXT_MODEL, prompt, 120_000), model: OLLAMA_TEXT_MODEL };
}

/** Extreu la fitxa d'un text (una crida LLM). null si el model no respon bé. */
export async function extractFitxa(
  nom: string,
  text: string,
  resum?: string | null,
  allowExternal = true
): Promise<{ fitxa: FitxaExtreta; model: string } | null> {
  const prompt = buildFitxaPrompt(nom, text.slice(0, FITXA_MAX_CHARS), resum);
  const { raw, model } = await callLLM(prompt, allowExternal);
  const fitxa = parseFitxaResponse(raw);
  return fitxa ? { fitxa, model } : null;
}

/** Coincidències de la fitxa amb municipis i diputats de Clio (sense LLM). */
export async function matchFitxaEntitats(fitxa: FitxaExtreta): Promise<FitxaIA["coincidencies"]> {
  const [municipis, persones] = await Promise.all([
    fitxa.municipis.length
      ? (async () => {
          const [ms, ss] = await Promise.all([
            prisma.municipi.findMany({ select: { id: true, nom: true } }),
            prisma.municipiSinonim.findMany({ select: { nom: true, municipiId: true } }),
          ]);
          return matchMunicipis(fitxa.municipis, buildMunicipiIndex(ms, ss));
        })()
      : Promise.resolve([]),
    fitxa.persones.length
      ? (async () => {
          const ps = await prisma.parlamentPerson.findMany({
            where: { actiu: true },
            select: { id: true, nom: true, codiPersona: true },
          });
          return matchPersones(fitxa.persones, ps);
        })()
      : Promise.resolve([]),
  ]);
  return { municipis, persones };
}

/** Genera i desa DriveNode.fitxaIA. No llança mai. */
export async function generarFitxaIA(
  nodeId: string,
  opts: { nom: string; text: string | null; resum: string | null; allowExternal?: boolean }
): Promise<FitxaIA | null> {
  if (!isFitxaEnabled()) return null;
  const text = opts.text?.trim() ?? "";
  if (text.length < 50) return null;
  try {
    const res = await extractFitxa(opts.nom, text, opts.resum, opts.allowExternal ?? true);
    if (!res) {
      logger.info({ nodeId }, "[drive-fitxa] El model no ha retornat una fitxa aprofitable");
      return null;
    }
    const fitxaIA: FitxaIA = {
      ...res.fitxa,
      versio: FITXA_VERSIO,
      coincidencies: await matchFitxaEntitats(res.fitxa),
      model: res.model,
      generatAt: new Date().toISOString(),
    };
    await prisma.driveNode.update({
      where: { id: nodeId },
      data: { fitxaIA: fitxaIA as unknown as Prisma.InputJsonValue },
    });
    return fitxaIA;
  } catch (err) {
    logger.error({ err: String(err), nodeId }, "[drive-fitxa] Error generant la fitxa");
    return null;
  }
}

/**
 * Ganxo únic al final del processament IA d'un node (lib/drive-ia.ts):
 * fitxa + comprovació de vigilàncies. No llança mai.
 */
export async function postProcessDriveIA(
  nodeId: string,
  data: { nom: string; text: string | null; resum: string | null; embedding: number[] | null; allowExternal?: boolean }
): Promise<void> {
  await generarFitxaIA(nodeId, data).catch(() => null);
  if (data.embedding?.length) {
    await checkVigilanciesForNode(nodeId, data.embedding).catch((err) =>
      logger.error({ err: String(err), nodeId }, "[drive-fitxa] Error comprovant vigilàncies")
    );
  }
}
