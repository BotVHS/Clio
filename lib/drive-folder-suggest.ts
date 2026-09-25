/**
 * Suggeriment de carpeta per a un fitxer del Drive a partir del seu context IA
 * (nom, resum i paraules clau). NOMÉS servidor.
 *
 * El fa servir:
 *  - POST /api/drive/suggest-folder (a petició de l'usuari des del panell).
 *  - lib/drive-suggeriments (en segon pla, després del processament IA dels
 *    fitxers pujats a l'arrel privada o a una carpeta "Safata"/"Inbox").
 *
 * Usa Anthropic si hi ha ANTHROPIC_API_KEY; si no, Ollama via `ollamaGenerate`
 * de lib/drive-ia (mateix client, capçaleres i host que la resta del Drive).
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { getNodesAccess, type DriveAccessUser } from "./drive-access";
import { esCarpetaSafata } from "./drive-tags";

export interface FolderCandidate {
  id: string;
  nom: string;
}

export interface FolderSuggestContext {
  nom: string;
  resumIA: string | null;
  paraulesClau: string[];
}

export interface FolderSuggestResult {
  suggestion: FolderCandidate | null;
  reason: string;
}

/** Màxim de carpetes que s'envien al model */
const MAX_FOLDERS = 30;

function buildPrompt(ctx: FolderSuggestContext, folders: FolderCandidate[], json: boolean): string {
  const folderList = folders.map((f) => f.nom).join(", ");
  const resposta = json
    ? `Respon ÚNICAMENT amb un JSON {"carpeta": "<nom exacte de la carpeta>"}. Si cap carpeta és adequada, respon {"carpeta": "cap"}.`
    : `Respon ÚNICAMENT amb el nom exacte de la carpeta, res més. Si cap carpeta és adequada, respon "cap".`;
  return `Nom del fitxer: "${ctx.nom}"
${ctx.resumIA ? `Resum: ${ctx.resumIA}` : ""}
${ctx.paraulesClau.length ? `Paraules clau: ${ctx.paraulesClau.join(", ")}` : ""}

Carpetes disponibles: ${folderList}

Quina carpeta és la més adequada per a aquest fitxer? ${resposta}`;
}

async function askAnthropic(prompt: string): Promise<string | null> {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const message = await client.messages.create({
    model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6",
    max_tokens: 100,
    messages: [{ role: "user", content: prompt }],
  });
  return message.content[0]?.type === "text" ? message.content[0].text.trim() : null;
}

async function askOllama(prompt: string): Promise<string | null> {
  // Import dinàmic: lib/drive-ia importa (indirectament) aquest mòdul
  const { ollamaGenerate, OLLAMA_TEXT_MODEL } = await import("./drive-ia");
  return ollamaGenerate(OLLAMA_TEXT_MODEL, prompt, 30_000);
}

/**
 * Interpreta la resposta del model (text pla o JSON {"carpeta": "..."}) i la
 * fa coincidir amb una carpeta candidata. null = "cap" o cap coincidència.
 */
export function matchFolderAnswer(raw: string | null | undefined, folders: readonly FolderCandidate[]): FolderCandidate | null {
  if (!raw) return null;
  let answer = raw.trim();
  if (answer.startsWith("{")) {
    try {
      const parsed = JSON.parse(answer) as Record<string, unknown>;
      const v = parsed.carpeta ?? parsed.folder ?? parsed.nom ?? Object.values(parsed)[0];
      answer = typeof v === "string" ? v : "";
    } catch {
      // Text no JSON: es tracta com a text pla
    }
  }
  // Els LLM sovint afegeixen cometes, punts o text extra: normalitzar abans de comparar
  const normalize = (v: string) =>
    v.trim().replace(/^["'«“`*]+|["'»”`*.:;!]+$/g, "").trim().toLowerCase();
  const wanted = normalize(answer.split("\n")[0] ?? "");
  if (!wanted || wanted.replace(/[."']/g, "") === "cap") return null;
  return folders.find((f) => normalize(f.nom) === wanted) ?? null;
}

/** Demana al model la carpeta més adequada d'entre `folders`. */
export async function suggestFolder(
  ctx: FolderSuggestContext,
  folders: readonly FolderCandidate[]
): Promise<FolderSuggestResult> {
  if (!ctx.resumIA && !ctx.paraulesClau.length) return { suggestion: null, reason: "Sense prou context IA" };
  const list = folders.slice(0, MAX_FOLDERS);
  if (!list.length) return { suggestion: null, reason: "Sense carpetes" };
  try {
    const useAnthropic = !!process.env.ANTHROPIC_API_KEY;
    const raw = useAnthropic
      ? await askAnthropic(buildPrompt(ctx, list, false))
      : await askOllama(buildPrompt(ctx, list, true));
    const matched = matchFolderAnswer(raw, list);
    return {
      suggestion: matched,
      reason: matched ? "Basat en el contingut del document" : "Cap coincidència clara",
    };
  } catch (err) {
    logger.warn({ err }, "[drive-folder-suggest] Error IA");
    return { suggestion: null, reason: "Error IA" };
  }
}

/**
 * Carpetes candidates d'un usuari: les seves carpetes vives (no a la paperera
 * ni sota una carpeta a la paperera) que pot editar, sense les safates
 * d'entrada ni les carpetes excloses (p. ex. la carpeta actual del fitxer).
 */
export async function getCandidateFolders(
  user: DriveAccessUser,
  exclude: readonly (string | null | undefined)[] = []
): Promise<FolderCandidate[]> {
  const excluded = new Set(exclude.filter((x): x is string => !!x));
  const rows = await prisma.driveNode.findMany({
    where: { ownerId: user.id, tipus: "CARPETA", eliminat: false },
    select: { id: true, nom: true },
    orderBy: { updatedAt: "desc" },
    take: MAX_FOLDERS * 2,
  });
  const candidates = rows.filter((f) => !excluded.has(f.id) && !esCarpetaSafata(f.nom));
  if (!candidates.length) return [];
  const acc = await getNodesAccess(user, candidates.map((f) => f.id));
  return candidates.filter((f) => {
    const a = acc.get(f.id);
    return !!a?.canEdit && !a.trashed;
  }).slice(0, MAX_FOLDERS);
}
