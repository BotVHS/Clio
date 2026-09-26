/**
 * Preguntes i respostes sobre carpetes del Drive (RAG sobre DriveChunk).
 *
 *  - liveFileIdsInSubtree / buildAskPrompt / extractCitations: funcions pures
 *    (testejades a __tests__/drive-ask.test.ts).
 *  - askDriveLlm: crida al LLM seguint el patró del xat de documents
 *    (Anthropic si hi ha ANTHROPIC_API_KEY; si no, Ollama).
 */

export interface AskTreeRow {
  id: string;
  parentId: string | null;
  tipus: string;
  eliminat: boolean;
}

/**
 * Fitxers "vius" d'un subarbre: ni el fitxer ni cap carpeta entre ell i l'arrel
 * són a la paperera. Les arrels poden ser fitxers o carpetes.
 */
export function liveFileIdsInSubtree(rows: readonly AskTreeRow[], rootIds: readonly string[]): string[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const children = new Map<string, AskTreeRow[]>();
  for (const r of rows) {
    if (!r.parentId) continue;
    const list = children.get(r.parentId) ?? [];
    list.push(r);
    children.set(r.parentId, list);
  }
  const out: string[] = [];
  const seen = new Set<string>();
  const queue = rootIds.map((id) => byId.get(id)).filter((r): r is AskTreeRow => !!r);
  while (queue.length) {
    const r = queue.shift()!;
    if (seen.has(r.id) || r.eliminat) continue;
    seen.add(r.id);
    if (r.tipus === "FITXER") out.push(r.id);
    else queue.push(...(children.get(r.id) ?? []));
  }
  return out;
}

export interface AskSource {
  n: number;
  nom: string;
  text: string;
}

/** Prompt amb els fragments numerats [1]..[k] i instruccions de citació. */
export function buildAskPrompt(pregunta: string, fonts: readonly AskSource[], maxCharsPerFont = 2000): string {
  const context = fonts
    .map((f) => `[${f.n}] (${f.nom})\n${f.text.slice(0, maxCharsPerFont)}`)
    .join("\n\n---\n\n");
  return `Ets un assistent que respon preguntes a partir de fragments de documents d'una carpeta.

INSTRUCCIONS:
- Respon en català, de forma concisa i directa.
- Basa't ÚNICAMENT en els fragments següents; no inventis informació.
- Cita les fonts amb el seu número entre claudàtors, p. ex. [1] o [2][3], just després de cada afirmació.
- Si els fragments no contenen la resposta, digues-ho clarament.

FRAGMENTS:
${context}

PREGUNTA: ${pregunta}

RESPOSTA:`;
}

/** Números de cita [n] presents a la resposta (únics, en ordre d'aparició, dins 1..max). */
export function extractCitations(resposta: string, max: number): number[] {
  const out: number[] = [];
  for (const m of Array.from(resposta.matchAll(/\[(\d{1,3})\]/g))) {
    const n = Number(m[1]);
    if (n >= 1 && n <= max && !out.includes(n)) out.push(n);
  }
  return out;
}

// ─── LLM ──────────────────────────────────────────────────────────────────────

const OLLAMA_HOST = process.env.OLLAMA_HOST || "http://localhost:11434";
const OLLAMA_TEXT_MODEL = process.env.OLLAMA_CHAT_MODEL || process.env.OLLAMA_MODEL || "llama3.2:3b";

function ollamaHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) headers["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
  return headers;
}

/**
 * Respon el prompt amb Anthropic (si hi ha clau) o Ollama. Llança si falla.
 * `localOnly`: mai un proveïdor extern (fonts CONFIDENCIAL/SECRET, lib/drive-classificacio).
 */
export async function askDriveLlm(prompt: string, opts: { localOnly?: boolean } = {}): Promise<string> {
  if (process.env.ANTHROPIC_API_KEY && !opts.localOnly) {
    const Anthropic = (await import("@anthropic-ai/sdk")).default;
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const message = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6",
      max_tokens: 1500,
      messages: [{ role: "user", content: prompt }],
    });
    const block = message.content[0];
    return block?.type === "text" ? block.text.trim() : "";
  }

  const res = await fetch(`${OLLAMA_HOST}/api/generate`, {
    method: "POST",
    headers: ollamaHeaders(),
    body: JSON.stringify({ model: OLLAMA_TEXT_MODEL, prompt, stream: false }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`Ollama error: ${res.status}`);
  const data = (await res.json()) as { response?: string };
  return data.response?.trim() ?? "";
}
