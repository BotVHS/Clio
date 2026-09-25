// POST /api/drive/suggest-folder — suggereix una carpeta per a un fitxer basat en el contingut
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { getNodeAccess } from "@/lib/drive-access";

const OLLAMA_HOST = process.env.OLLAMA_HOST || "http://localhost:11434";
const OLLAMA_TEXT_MODEL =
  process.env.OLLAMA_MODEL || process.env.OLLAMA_CHAT_MODEL || "llama3.2";

function ollamaHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) {
    headers["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
  }
  return headers;
}

async function suggestFolderWithOllama(
  nom: string,
  resumIA: string | null,
  paraulesClau: string[],
  folderList: string
): Promise<string | null> {
  const prompt = `Nom del fitxer: "${nom}"
${resumIA ? `Resum: ${resumIA}` : ""}
${paraulesClau.length ? `Paraules clau: ${paraulesClau.join(", ")}` : ""}

Carpetes disponibles: ${folderList}

Quina carpeta és la més adequada per a aquest fitxer? Respon ÚNICAMENT amb el nom exacte de la carpeta, res més. Si cap carpeta és adequada, respon "cap".`;

  const res = await fetch(`${OLLAMA_HOST}/api/generate`, {
    method: "POST",
    headers: ollamaHeaders(),
    body: JSON.stringify({
      model: OLLAMA_TEXT_MODEL,
      prompt,
      stream: false,
    }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as { response?: string };
  return data.response?.trim() ?? null;
}

async function suggestFolderWithAnthropic(
  nom: string,
  resumIA: string | null,
  paraulesClau: string[],
  folderList: string
): Promise<string | null> {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const message = await client.messages.create({
    model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6",
    max_tokens: 100,
    messages: [
      {
        role: "user",
        content: `Nom del fitxer: "${nom}"
${resumIA ? `Resum: ${resumIA}` : ""}
${paraulesClau.length ? `Paraules clau: ${paraulesClau.join(", ")}` : ""}

Carpetes disponibles: ${folderList}

Quina carpeta és la més adequada per a aquest fitxer? Respon ÚNICAMENT amb el nom exacte de la carpeta, res més. Si cap carpeta és adequada, respon "cap".`,
      },
    ],
  });

  return message.content[0].type === "text" ? message.content[0].text.trim() : null;
}

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive.ia", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive-suggest-folder:${session.user.id}`, 30, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa sol·licituds. Torna-ho a provar d'aquí a uns minuts.", "RATE_LIMITED", 429);

  let body: { nodeId?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  const nodeId = body?.nodeId;
  if (typeof nodeId !== "string" || !nodeId) return errorResponse("nodeId requerit", "BAD_REQUEST", 400);

  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: { nom: true, resumIA: true, paraulesClauIA: true, mimetype: true, eliminat: true },
  });

  if (!node || node.eliminat) return errorResponse("No trobat", "NOT_FOUND", 404);
  // Regla única (lib/drive-access): cal poder veure el fitxer (propietari, admin,
  // Espai Comú o compartició USER/GRUP, també heretada). Sense accés → 404.
  const access = await getNodeAccess(session.user, nodeId);
  if (!access.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!node.resumIA && !node.paraulesClauIA?.length) {
    return Response.json({ suggestion: null, reason: "Sense prou context IA" });
  }

  // Get user's existing folders
  const folders = await prisma.driveNode.findMany({
    where: { ownerId: session.user.id, tipus: "CARPETA", eliminat: false },
    select: { id: true, nom: true },
    take: 30,
  });

  if (!folders.length) return Response.json({ suggestion: null, reason: "Sense carpetes" });

  const folderList = folders.map((f) => f.nom).join(", ");
  const paraulesClau = (node.paraulesClauIA as string[] | null) ?? [];

  try {
    let suggestedName: string | null = null;

    if (process.env.ANTHROPIC_API_KEY) {
      suggestedName = await suggestFolderWithAnthropic(
        node.nom,
        node.resumIA,
        paraulesClau,
        folderList
      );
    } else {
      suggestedName = await suggestFolderWithOllama(
        node.nom,
        node.resumIA,
        paraulesClau,
        folderList
      );
    }

    if (!suggestedName || suggestedName.trim().toLowerCase().replace(/[."']/g, "") === "cap") {
      return Response.json({ suggestion: null, reason: "Cap coincidència clara" });
    }

    // Els LLM sovint afegeixen cometes, punts o text extra: normalitzar abans de comparar
    const normalize = (v: string) =>
      v.trim().replace(/^["'«“`*]+|["'»”`*.:;!]+$/g, "").trim().toLowerCase();
    const wanted = normalize(suggestedName.split("\n")[0] ?? "");
    const matched = folders.find((f) => normalize(f.nom) === wanted);

    return Response.json({
      suggestion: matched ? { id: matched.id, nom: matched.nom } : null,
      reason: matched ? "Basat en el contingut del document" : "Cap coincidència clara",
    });
  } catch {
    return Response.json({ suggestion: null, reason: "Error IA" });
  }
}
