/**
 * Servei d'anàlisi IA per a posts de xarxes socials.
 *
 * Funcionalitats:
 *  - Visió: descripció d'imatges via model LLaVA (Ollama)
 *  - Anàlisi de text: resum, sentiment, detecció de contingut crític, temes
 *
 * Variables d'entorn:
 *  - OLLAMA_HOST          (default: http://localhost:11434)
 *  - OLLAMA_API_KEY       (opcional, per autenticació)
 *  - OLLAMA_VISION_MODEL  (default: llava)
 *  - OLLAMA_MODEL         (model de text, per a l'anàlisi)
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { generateEmbedding, buildEmbeddingTextPostSocial } from "./embeddings";
import type { SentimentPost, Prisma } from "@prisma/client";

const OLLAMA_HOST = process.env.OLLAMA_HOST || "http://localhost:11434";
const OLLAMA_VISION_MODEL = process.env.OLLAMA_VISION_MODEL || "llava";
const OLLAMA_TEXT_MODEL =
  process.env.OLLAMA_MODEL ||
  process.env.OLLAMA_CHAT_MODEL ||
  "llama3.2";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function ollamaHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) {
    headers["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
  }
  return headers;
}

/**
 * Descarrega una imatge i la converteix a base64.
 * Retorna null si la descàrrega falla (per no bloquejar l'anàlisi).
 */
async function fetchImageAsBase64(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    return Buffer.from(buffer).toString("base64");
  } catch {
    return null;
  }
}

/**
 * Descriu el contingut d'una imatge via Ollama (LLaVA o similar).
 */
async function describeImage(imageBase64: string): Promise<string> {
  const res = await fetch(`${OLLAMA_HOST}/api/generate`, {
    method: "POST",
    headers: ollamaHeaders(),
    body: JSON.stringify({
      model: OLLAMA_VISION_MODEL,
      prompt:
        "Descriu de manera objectiva i concisa el contingut d'aquesta imatge en el context d'una publicació de xarxa social d'un partit polític. " +
        "Inclou: persones visibles, text visible, context o lloc, elements simbòlics rellevants (banderes, símbols, colors). " +
        "Respon en català. Màxim 3 frases.",
      images: [imageBase64],
      stream: false,
    }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Ollama vision error ${res.status}: ${body}`);
  }

  const data = await res.json();
  return (data.response as string) || "";
}

interface AnalisiResult {
  resum: string;
  esCritic: boolean;
  justificacioCritic: string | null;
  sentiment: SentimentPost;
  sentimentScore: number;
  temes: string[];
}

/**
 * Analitza el text del post (resum, sentiment, críticitat, temes) via Ollama.
 */
async function analyzeText(
  textPost: string | null,
  plataforma: string,
  descripcioImatgesIA: string | null
): Promise<AnalisiResult> {
  const imageContext = descripcioImatgesIA
    ? `Context de les imatges:\n${descripcioImatgesIA}`
    : "Sense imatges.";

  const textContext = textPost?.trim()
    ? `Text del post:\n${textPost}`
    : "Sense text.";

  const prompt = `Ets un analitzador especialitzat en comunicació política a xarxes socials. Respon ÚNICAMENT amb un objecte JSON vàlid, sense cap text addicional.

Analitza el següent post de xarxa social i retorna:
- "resum": resum neutre d'1-2 frases del contingut del post
- "esCritic": true si el post conté contingut políticament sensible, provocatiu, informatiu crític o que requereixi atenció; false altrament
- "justificacioCritic": si esCritic=true, explica breument per què (màxim 1 frase); null altrament
- "sentiment": un de ["POSITIU","NEGATIU","NEUTRE","MIXT"]
- "sentimentScore": número de -1.0 (molt negatiu) a 1.0 (molt positiu)
- "temes": array de màxim 5 temes o paraules clau del post

${imageContext}

${textContext}

Plataforma: ${plataforma}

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
    signal: AbortSignal.timeout(60_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Ollama text analysis error ${res.status}: ${body}`);
  }

  const data = await res.json();
  const rawText: string = data.response || "{}";

  // Intenta parsejar directament, amb fallback per regex
  let parsed: Partial<AnalisiResult>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const match = rawText.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        parsed = JSON.parse(match[0]);
      } catch {
        parsed = {};
      }
    } else {
      parsed = {};
    }
  }

  const validSentiments: SentimentPost[] = ["POSITIU", "NEGATIU", "NEUTRE", "MIXT"];
  const sentiment = validSentiments.includes(parsed.sentiment as SentimentPost)
    ? (parsed.sentiment as SentimentPost)
    : "NEUTRE";

  return {
    resum: typeof parsed.resum === "string" ? parsed.resum : "Sense resum disponible.",
    esCritic: parsed.esCritic === true,
    justificacioCritic:
      parsed.esCritic && typeof parsed.justificacioCritic === "string"
        ? parsed.justificacioCritic
        : null,
    sentiment,
    sentimentScore:
      typeof parsed.sentimentScore === "number"
        ? Math.max(-1, Math.min(1, parsed.sentimentScore))
        : 0,
    temes: Array.isArray(parsed.temes)
      ? (parsed.temes as unknown[]).filter((t) => typeof t === "string").slice(0, 5) as string[]
      : [],
  };
}

// ─── Funció principal (fire-and-forget) ───────────────────────────────────────

/**
 * Processa un post de xarxa social amb IA:
 *  1. Descriu les imatges (si n'hi ha)
 *  2. Analitza el text (resum, sentiment, críticitat, temes)
 *
 * Dissenyada per cridar-se com a fire-and-forget des de l'API route.
 * Mai propaga errors cap a l'exterior.
 */
export async function analyzePostAsync(postId: string): Promise<void> {
  try {
    const post = await prisma.postSocial.findUnique({
      where: { id: postId },
      include: { compte: { select: { plataforma: true } } },
    });

    if (!post) {
      logger.warn({ postId }, "[xarxes-analisi] Post no trobat");
      return;
    }

    // Marca com a PROCESSANT
    await prisma.postSocial.update({
      where: { id: postId },
      data: { analisiEstat: "PROCESSANT" },
    });

    // ── Pas 1: Visió d'imatges ─────────────────────────────────────────────
    let descripcioImatgesIA: string | null = null;

    if (post.imatgesUrl.length > 0) {
      const descriptions: string[] = [];
      // Processa màxim 4 imatges per evitar timeouts
      const urlsToProcess = post.imatgesUrl.slice(0, 4);

      for (const url of urlsToProcess) {
        const base64 = await fetchImageAsBase64(url);
        if (!base64) continue;
        try {
          const desc = await describeImage(base64);
          if (desc.trim()) descriptions.push(desc.trim());
        } catch (err) {
          logger.warn({ err, url }, "[xarxes-analisi] Error descrivint imatge");
        }
      }

      if (descriptions.length > 0) {
        descripcioImatgesIA = descriptions
          .map((d, i) => `Imatge ${i + 1}: ${d}`)
          .join("\n");
      }
    }

    // ── Pas 2: Anàlisi de text ────────────────────────────────────────────
    const analisi = await analyzeText(
      post.textPost,
      post.compte.plataforma,
      descripcioImatgesIA
    );

    // ── Pas 3: Desa resultats ─────────────────────────────────────────────
    await prisma.postSocial.update({
      where: { id: postId },
      data: {
        analisiEstat: "COMPLETAT",
        descripcioImatgesIA,
        resumIA: analisi.resum,
        esCritic: analisi.esCritic,
        justificacioCritic: analisi.justificacioCritic,
        sentiment: analisi.sentiment,
        sentimentScore: analisi.sentimentScore,
        temesIA: analisi.temes,
        modelIA: `vision:${OLLAMA_VISION_MODEL} / text:${OLLAMA_TEXT_MODEL}`,
        analisiAt: new Date(),
        analisiError: null,
      },
    });

    logger.info({ postId }, "[xarxes-analisi] Anàlisi completada");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error({ err, postId }, "[xarxes-analisi] Error en l'anàlisi");

    try {
      await prisma.postSocial.update({
        where: { id: postId },
        data: {
          analisiEstat: "ERROR",
          analisiError: message.slice(0, 500),
        },
      });
    } catch (updateErr) {
      logger.error({ updateErr, postId }, "[xarxes-analisi] Error actualitzant estat ERROR");
    }
  }
}

// ─── Embedding per a la Base de Coneixement ────────────────────────────────────

/**
 * Genera (o regenera) l'embedding semàntic d'un post marcat per a la Base de
 * Coneixement, perquè hi aparegui a la cerca universal i a l'eina MCP
 * cerca_base_coneixement. Fire-and-forget: mai propaga errors.
 */
export async function generatePostEmbeddingAsync(postId: string): Promise<void> {
  try {
    const post = await prisma.postSocial.findUnique({
      where: { id: postId },
      include: { compte: { select: { nom: true, plataforma: true } } },
    });
    if (!post || !post.enBaseConeixement) return;

    const text = buildEmbeddingTextPostSocial({
      compteNom: post.compte.nom,
      plataforma: post.compte.plataforma,
      dataPublicacio: post.dataPublicacio,
      textPost: post.textPost,
      resumIA: post.resumIA,
      temesIA: post.temesIA,
    });
    if (!text.trim()) return;

    const embedding = await generateEmbedding(text);
    const embeddingModel = process.env.OLLAMA_EMBED_MODEL || process.env.OPENAI_EMBED_MODEL || "unknown";

    await prisma.postSocial.update({
      where: { id: postId },
      data: {
        embedding: embedding as unknown as Prisma.InputJsonValue,
        embeddingModel,
        embeddingAt: new Date(),
      },
    });

    logger.info({ postId }, "[xarxes-analisi] Embedding de post generat");
  } catch (err) {
    logger.warn({ err, postId }, "[xarxes-analisi] Error generant l'embedding del post");
  }
}
