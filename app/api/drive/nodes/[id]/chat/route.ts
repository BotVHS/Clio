// POST /api/drive/nodes/[id]/chat — xat sobre un document
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";
import { allowExternalAI } from "@/lib/drive-classificacio";
import { checkRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { generateEmbedding } from "@/lib/embeddings";
import { searchChunks } from "@/lib/drive-chunks-index";

const OLLAMA_HOST = process.env.OLLAMA_HOST || "http://localhost:11434";
const OLLAMA_TEXT_MODEL =
  process.env.OLLAMA_CHAT_MODEL || process.env.OLLAMA_MODEL || "llama3.2:3b";

function ollamaHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) {
    headers["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
  }
  return headers;
}

async function askOllama(systemPrompt: string, question: string): Promise<string> {
  const prompt = `${systemPrompt}

PREGUNTA: ${question}

Respon en català de forma concisa i directa basant-te únicament en el contingut del document. Si la informació no es troba al document, indica-ho clarament.`;

  const res = await fetch(`${OLLAMA_HOST}/api/generate`, {
    method: "POST",
    headers: ollamaHeaders(),
    body: JSON.stringify({
      model: OLLAMA_TEXT_MODEL,
      prompt,
      stream: false,
    }),
    signal: AbortSignal.timeout(90_000),
  });

  if (!res.ok) {
    if (res.status === 404) {
      // Try to list available models for a helpful message
      let available = "";
      try {
        const tagsRes = await fetch(`${OLLAMA_HOST}/api/tags`, { headers: ollamaHeaders() });
        if (tagsRes.ok) {
          const tags = (await tagsRes.json()) as { models?: { name: string }[] };
          const chatModels = tags.models?.filter(m => !m.name.includes("embed")).map(m => m.name) ?? [];
          available = chatModels.length ? ` Models disponibles: ${chatModels.join(", ")}` : "";
        }
      } catch { /* ignore */ }
      throw new Error(`Model "${OLLAMA_TEXT_MODEL}" no trobat a Ollama.${available} Configura OLLAMA_CHAT_MODEL.`);
    }
    throw new Error(`Ollama error: ${res.status}`);
  }
  const data = (await res.json()) as { response?: string };
  return data.response?.trim() ?? "";
}

async function askAnthropic(systemPrompt: string, question: string): Promise<string> {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const message = await client.messages.create({
    model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6",
    max_tokens: 1024,
    messages: [
      {
        role: "user",
        content: `${systemPrompt}

PREGUNTA: ${question}

Respon en català de forma concisa i directa basant-te únicament en el contingut del document. Si la informació no es troba al document, indica-ho clarament.`,
      },
    ],
  });

  return message.content[0].type === "text" ? message.content[0].text : "";
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive.ia", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  // Cada pregunta és una crida al LLM (cost / càrrega): límit per usuari
  const rl = checkRateLimit(`drive-chat:${session.user.id}`, 30, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa preguntes. Torna-ho a provar d'aquí a uns minuts.", "RATE_LIMITED", 429);

  const { id } = await params;
  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: {
      ownerId: true,
      esCompartit: true,
      eliminat: true,
      textExtret: true,
      resumIA: true,
      nom: true,
    },
  });

  if (!node || node.eliminat) return errorResponse("No trobat", "NOT_FOUND", 404);
  // Preguntar sobre el document = llegir-lo: n'hi ha prou amb canView
  const access = await getNodeAccess(session.user, id);
  if (!access.canView) {
    return access.trashed
      ? errorResponse("No trobat", "NOT_FOUND", 404)
      : errorResponse("Sense permisos", "FORBIDDEN", 403);
  }
  if (!node.textExtret) {
    return errorResponse(
      "Aquest document no té text extret. Reprocessa'l primer.",
      "BAD_REQUEST",
      400
    );
  }

  let body: { question?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  const question = body?.question;
  if (typeof question !== "string" || !question.trim()) return errorResponse("Pregunta requerida", "BAD_REQUEST", 400);
  if (question.length > 2000) return errorResponse("La pregunta és massa llarga (màxim 2.000 caràcters)", "VALIDATION_ERROR", 400);

  // Documents curts: text sencer. Llargs: els fragments (DriveChunk) més
  // rellevants per a la pregunta, en ordre del document; si no n'hi ha o falla
  // l'embedding, els primers 8000 caràcters (comportament anterior).
  let contextText = node.textExtret.slice(0, 8000);
  if (node.textExtret.length > 8000) {
    try {
      const top = await searchChunks([id], await generateEmbedding(question.trim()), 6);
      if (top.length) {
        contextText = top
          .sort((a, b) => a.idx - b.idx)
          .map((c) => c.text)
          .join("\n\n[…]\n\n");
      }
    } catch (err) {
      console.warn("[drive-chat] Sense fragments rellevants, s'usa l'inici del text:", err);
    }
  }

  const systemPrompt = `Ets un assistent que respon preguntes sobre documents. El document es diu "${node.nom}".

CONTINGUT DEL DOCUMENT:
${contextText}`;

  try {
    let answer: string;

    // Anthropic si hi ha clau i l'etiqueta ho permet (CONFIDENCIAL/SECRET: només Ollama local)
    if (process.env.ANTHROPIC_API_KEY && allowExternalAI(access.classificacio)) {
      answer = await askAnthropic(systemPrompt, question.trim());
    } else {
      answer = await askOllama(systemPrompt, question.trim());
    }

    if (!answer) {
      return errorResponse("No s'ha pogut obtenir resposta", "BAD_GATEWAY", 502);
    }

    return Response.json({ answer });
  } catch (err) {
    console.error("[drive-chat] Error:", err);
    return errorResponse("Error processant la pregunta", "BAD_GATEWAY", 502);
  }
}
