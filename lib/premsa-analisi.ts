/**
 * Servei d'anàlisi de notícies via Ollama:
 *  1. Resumeix la notícia i extreu temes
 *  2. Comprova si el contingut coincideix amb els termes de monitoratge dels usuaris
 *  3. Crea AlertaNoticia per als usuaris amb termes coincidents
 *
 * Variables d'entorn:
 *  - OLLAMA_HOST       (default: http://localhost:11434)
 *  - OLLAMA_CHAT_MODEL (default: llama3.2)
 */

import { prisma } from "./prisma";
import { logger } from "./logger";

const OLLAMA_HOST = process.env.OLLAMA_HOST || "http://localhost:11434";
const OLLAMA_TEXT_MODEL =
  process.env.OLLAMA_MODEL ||
  process.env.OLLAMA_CHAT_MODEL ||
  "llama3.2";

function ollamaHeaders(): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) h["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
  return h;
}

// ─── Pas 1: Anàlisi de la notícia ────────────────────────────────────────────

interface NoticiaAnalisi {
  resumIA: string;
  temes: string[];
}

async function analyzeNoticia(
  titol: string,
  resum: string | null,
  contingut: string | null
): Promise<NoticiaAnalisi> {
  const context = [
    `Títol: ${titol}`,
    resum ? `Resum: ${resum}` : null,
    contingut ? `Contingut: ${contingut.slice(0, 3000)}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");

  const prompt = `Ets un analitzador de notícies polítiques catalanes. Respon ÚNICAMENT amb un objecte JSON vàlid, sense cap text addicional.

Analitza la següent notícia i retorna:
- "resumIA": resum neutre d'1-2 frases del contingut
- "temes": array de màxim 6 paraules clau o temes principals (en català)

Notícia:
${context}

Respon només amb JSON:`;

  const res = await fetch(`${OLLAMA_HOST}/api/generate`, {
    method: "POST",
    headers: ollamaHeaders(),
    body: JSON.stringify({
      model: OLLAMA_TEXT_MODEL,
      prompt,
      stream: false,
      format: "json",
    }),
    signal: AbortSignal.timeout(45_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Ollama error ${res.status}: ${body}`);
  }

  const data = await res.json();
  const rawText: string = data.response || "{}";

  let parsed: Partial<NoticiaAnalisi>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const match = rawText.match(/\{[\s\S]*\}/);
    parsed = match ? JSON.parse(match[0]).catch(() => ({})) : {};
  }

  return {
    resumIA: typeof parsed.resumIA === "string" ? parsed.resumIA : "Sense resum disponible.",
    temes: Array.isArray(parsed.temes)
      ? (parsed.temes as unknown[]).filter((t) => typeof t === "string").slice(0, 6) as string[]
      : [],
  };
}

// ─── Pas 2: Matching de termes ────────────────────────────────────────────────

/**
 * Comprova si una notícia és rellevant per a un terme de cerca.
 * Primer fa una cerca simple de text, i si és ambigua, demana a Ollama.
 */
async function isRelevantForTerMe(
  terme: string,
  titol: string,
  resumIA: string,
  temes: string[]
): Promise<boolean> {
  const termeLower = terme.toLowerCase();
  const textToSearch = `${titol} ${resumIA} ${temes.join(" ")}`.toLowerCase();

  // Cerca directa de text (cas trivial)
  if (textToSearch.includes(termeLower)) return true;

  // Si el terme té múltiples paraules, comprova paraules individuals
  const words = termeLower.split(/\s+/).filter((w) => w.length > 3);
  if (words.length > 1 && words.every((w) => textToSearch.includes(w))) return true;

  // Comprovació semàntica via Ollama per termes no coincidents directament
  try {
    const prompt = `Respon ÚNICAMENT amb "SI" o "NO" (sense cap altra paraula).

La següent notícia és rellevant per al terme de monitoratge "${terme}"?

Títol: ${titol}
Resum: ${resumIA}
Temes: ${temes.join(", ")}

Respon:`;

    const res = await fetch(`${OLLAMA_HOST}/api/generate`, {
      method: "POST",
      headers: ollamaHeaders(),
      body: JSON.stringify({
        model: OLLAMA_TEXT_MODEL,
        prompt,
        stream: false,
      }),
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) return false;

    const data = await res.json();
    const answer: string = (data.response || "").trim().toUpperCase();
    return answer.startsWith("SI") || answer.startsWith("SÍ") || answer === "YES";
  } catch {
    return false;
  }
}

// ─── Funció principal ─────────────────────────────────────────────────────────

/**
 * Processa una notícia pendent d'anàlisi:
 *  1. Genera resum IA i temes
 *  2. Compara amb termes actius de tots els usuaris
 *  3. Crea AlertaNoticia per a les coincidències
 *
 * Dissenyada per cridar-se com a fire-and-forget.
 */
export async function analyzeNoticiaAsync(noticiaId: string): Promise<void> {
  try {
    const noticia = await prisma.noticia.findUnique({
      where: { id: noticiaId },
      select: {
        id: true,
        titol: true,
        resum: true,
        contingut: true,
        processatIA: true,
      },
    });

    if (!noticia || noticia.processatIA === "COMPLETAT") return;

    await prisma.noticia.update({
      where: { id: noticiaId },
      data: { processatIA: "PROCESSANT" },
    });

    // ── Pas 1: Anàlisi IA ────────────────────────────────────────────────────
    const analisi = await analyzeNoticia(
      noticia.titol,
      noticia.resum,
      noticia.contingut
    );

    await prisma.noticia.update({
      where: { id: noticiaId },
      data: {
        resumIA: analisi.resumIA,
        temes: analisi.temes,
        processatIA: "COMPLETAT",
        processatIAAt: new Date(),
        analisiError: null,
      },
    });

    // ── Pas 2: Cerca termes actius ────────────────────────────────────────────
    const termes = await prisma.termeMonitoratge.findMany({
      where: { actiu: true },
      select: { id: true, userId: true, terme: true },
    });

    if (!termes.length) return;

    // ── Pas 3: Matching i creació d'alertes ───────────────────────────────────
    for (const terme of termes) {
      try {
        const relevant = await isRelevantForTerMe(
          terme.terme,
          noticia.titol,
          analisi.resumIA,
          analisi.temes
        );

        if (relevant) {
          await prisma.alertaNoticia.upsert({
            where: {
              userId_noticiaId_termeId: {
                userId: terme.userId,
                noticiaId,
                termeId: terme.id,
              },
            },
            create: {
              userId: terme.userId,
              noticiaId,
              termeId: terme.id,
              llegida: false,
            },
            update: {},
          });
        }
      } catch (err) {
        logger.warn(
          { noticiaId, termeId: terme.id, err },
          "[premsa-analisi] Error matching terme"
        );
      }
    }

    logger.info({ noticiaId }, "[premsa-analisi] Notícia analitzada");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ noticiaId, err }, "[premsa-analisi] Error en l'anàlisi");

    try {
      await prisma.noticia.update({
        where: { id: noticiaId },
        data: {
          processatIA: "ERROR",
          analisiError: msg.slice(0, 500),
        },
      });
    } catch {
      // ignore
    }
  }
}

/**
 * Processa en batch totes les notícies pendents d'anàlisi (màx. 20 per crida).
 */
export async function processPendingNoticies(limit = 20): Promise<number> {
  const pendents = await prisma.noticia.findMany({
    where: { processatIA: "PENDENT" },
    orderBy: { createdAt: "asc" },
    take: limit,
    select: { id: true },
  });

  if (!pendents.length) return 0;

  // Processa seqüencialment per no saturar Ollama
  for (const n of pendents) {
    await analyzeNoticiaAsync(n.id);
  }

  return pendents.length;
}
