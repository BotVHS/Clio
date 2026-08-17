/**
 * Servei de generació d'embeddings de text.
 *
 * Proveïdors suportats (per ordre de prioritat):
 *  1. Ollama  — OLLAMA_HOST + OLLAMA_EMBED_MODEL
 *  2. OpenAI  — OPENAI_API_KEY + OPENAI_EMBED_MODEL (o compatible com DeepSeek)
 *
 * El text d'entrada es construeix concatenant els camps textuals de la intervenció.
 */

const OLLAMA_EMBED_MODEL =
  process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text";

const OPENAI_EMBED_MODEL =
  process.env.OPENAI_EMBED_MODEL || "text-embedding-3-small";

// Màxim de caràcters per embedding (evita tokens excessius)
const MAX_TEXT_CHARS = 4000;

/** Removes PDF line-break hyphens so words like "le-\nhendakari" → "lehendakari". */
function dehyphenate(text: string): string {
  return text.replace(/(\w)-\s*[\r\n]+\s*(\w)/g, "$1$2");
}

// ─── Proveïdors ───────────────────────────────────────────────────────────────

async function embedOllama(text: string): Promise<number[]> {
  const host = process.env.OLLAMA_HOST || "http://localhost:11434";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) {
    headers["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
  }

  // Ollama ≥0.4 uses /api/embed with `input` field and returns `embeddings[][]`
  const res = await fetch(`${host}/api/embed`, {
    method: "POST",
    headers,
    body: JSON.stringify({ model: OLLAMA_EMBED_MODEL, input: text }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Ollama embed error ${res.status}: ${body}`);
  }

  const data = await res.json();
  // New API: { embeddings: [[...]] }
  const vector = Array.isArray(data.embeddings?.[0])
    ? data.embeddings[0]
    : Array.isArray(data.embedding)   // legacy fallback
    ? data.embedding
    : null;

  if (!vector) throw new Error("Ollama: resposta sense camp embedding");
  return vector as number[];
}

async function embedOpenAICompat(text: string): Promise<number[]> {
  const baseUrl =
    process.env.OPENAI_BASE_URL ||
    process.env.DEEPSEEK_BASE_URL ||
    "https://api.openai.com/v1";
  const apiKey =
    process.env.OPENAI_API_KEY || process.env.DEEPSEEK_API_KEY || "";

  const res = await fetch(`${baseUrl}/embeddings`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model: OPENAI_EMBED_MODEL, input: text }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`OpenAI embeddings error ${res.status}: ${body}`);
  }

  const data = await res.json();
  const vector = data?.data?.[0]?.embedding;
  if (!Array.isArray(vector)) {
    throw new Error("OpenAI: resposta sense embedding");
  }
  return vector as number[];
}

// ─── API pública ──────────────────────────────────────────────────────────────

export type EmbeddingProvider = "ollama" | "openai";

/**
 * Retorna quin proveïdor s'usarà i el nom del model.
 */
export function getEmbeddingProvider(): { provider: EmbeddingProvider; model: string } {
  if (process.env.OLLAMA_HOST || process.env.OLLAMA_API_KEY) {
    return { provider: "ollama", model: OLLAMA_EMBED_MODEL };
  }
  if (process.env.OPENAI_API_KEY || process.env.DEEPSEEK_API_KEY) {
    return { provider: "openai", model: OPENAI_EMBED_MODEL };
  }
  // Fallback: intent Ollama local
  return { provider: "ollama", model: OLLAMA_EMBED_MODEL };
}

/**
 * Genera l'embedding d'un text.
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  const { provider } = getEmbeddingProvider();
  if (provider === "openai") return embedOpenAICompat(text);
  return embedOllama(text);
}

/**
 * Construeix el text a embeddir a partir dels camps d'una proposta de resolució.
 */
export function buildEmbeddingTextPR(pr: {
  titol: string;
  numero?: string | null;
  resum?: string | null;
  contingut?: string | null;
  temesPrincipals?: string[];
  tags?: string[];
}): string {
  const parts: string[] = [];
  if (pr.titol) parts.push(`Títol: ${pr.titol}`);
  if (pr.numero) parts.push(`Número: ${pr.numero}`);
  if (pr.temesPrincipals?.length) parts.push(`Temes: ${pr.temesPrincipals.join(", ")}`);
  if (pr.tags?.length) parts.push(`Etiquetes: ${pr.tags.join(", ")}`);
  if (pr.resum) parts.push(`Resum: ${pr.resum}`);
  if (pr.contingut) parts.push(`Text: ${dehyphenate(pr.contingut)}`);
  return parts.join("\n").slice(0, MAX_TEXT_CHARS);
}

/**
 * Construeix el text a embeddir a partir dels camps d'un decret d'alcaldia.
 */
export function buildEmbeddingTextDecret(decret: {
  titol: string;
  numero?: string | null;
  ajuntament?: string | null;
  alcalde?: string | null;
  resum?: string | null;
  contingut?: string | null;
  temesPrincipals?: string[];
  tags?: string[];
}): string {
  const parts: string[] = [];
  if (decret.titol) parts.push(`Títol: ${decret.titol}`);
  if (decret.numero) parts.push(`Número: ${decret.numero}`);
  if (decret.ajuntament) parts.push(`Ajuntament: ${decret.ajuntament}`);
  if (decret.alcalde) parts.push(`Alcalde: ${decret.alcalde}`);
  if (decret.temesPrincipals?.length) parts.push(`Temes: ${decret.temesPrincipals.join(", ")}`);
  if (decret.tags?.length) parts.push(`Etiquetes: ${decret.tags.join(", ")}`);
  if (decret.resum) parts.push(`Resum: ${decret.resum}`);
  if (decret.contingut) parts.push(`Text: ${dehyphenate(decret.contingut)}`);
  return parts.join("\n").slice(0, MAX_TEXT_CHARS);
}

/**
 * Construeix el text a embeddir a partir dels camps d'un document de la
 * Base de Coneixement (programa electoral, programa marc, nota de premsa...).
 */
export function buildEmbeddingTextConeixement(doc: {
  nom: string;
  tipus: string;
  contingut?: string | null;
  temesPrincipals?: string[];
  tags?: string[];
}): string {
  const parts: string[] = [];
  if (doc.nom) parts.push(`Títol: ${doc.nom}`);
  if (doc.tipus) parts.push(`Tipus: ${doc.tipus}`);
  if (doc.temesPrincipals?.length) parts.push(`Temes: ${doc.temesPrincipals.join(", ")}`);
  if (doc.tags?.length) parts.push(`Etiquetes: ${doc.tags.join(", ")}`);
  if (doc.contingut) parts.push(`Text: ${dehyphenate(doc.contingut)}`);
  return parts.join("\n").slice(0, MAX_TEXT_CHARS);
}

/**
 * Construeix el text a embeddir a partir dels camps d'un post de xarxes
 * socials marcat per a la Base de Coneixement.
 */
export function buildEmbeddingTextPostSocial(post: {
  compteNom: string;
  plataforma: string;
  dataPublicacio: Date;
  textPost?: string | null;
  resumIA?: string | null;
  temesIA?: string[];
}): string {
  const parts: string[] = [];
  parts.push(`Compte: ${post.compteNom} (${post.plataforma})`);
  parts.push(`Data: ${post.dataPublicacio.toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric" })}`);
  if (post.temesIA?.length) parts.push(`Temes: ${post.temesIA.join(", ")}`);
  if (post.resumIA) parts.push(`Resum: ${post.resumIA}`);
  if (post.textPost) parts.push(`Text: ${dehyphenate(post.textPost)}`);
  return parts.join("\n").slice(0, MAX_TEXT_CHARS);
}

/**
 * Construeix el text a embeddir a partir dels camps d'una intervenció.
 */
export function buildEmbeddingText(intervencio: {
  politic: string;
  tipusIntervencio: string;
  tipusSessio?: string | null;
  resum?: string | null;
  textComplet?: string | null;
  temesPrincipals?: string[];
  tags?: string[];
  comissio?: { nom: string } | null;
}): string {
  const parts: string[] = [];

  if (intervencio.politic) parts.push(`Polític: ${intervencio.politic}`);
  if (intervencio.comissio?.nom) parts.push(`Comissió: ${intervencio.comissio.nom}`);
  if (intervencio.tipusSessio) parts.push(`Sessió: ${intervencio.tipusSessio}`);
  parts.push(`Tipus: ${intervencio.tipusIntervencio}`);
  if (intervencio.temesPrincipals?.length) {
    parts.push(`Temes: ${intervencio.temesPrincipals.join(", ")}`);
  }
  if (intervencio.tags?.length) {
    parts.push(`Etiquetes: ${intervencio.tags.join(", ")}`);
  }
  if (intervencio.resum) parts.push(`Resum: ${intervencio.resum}`);
  if (intervencio.textComplet) parts.push(`Text: ${dehyphenate(intervencio.textComplet)}`);

  return parts.join("\n").slice(0, MAX_TEXT_CHARS);
}
