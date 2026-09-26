// POST /api/drive/ask — preguntes sobre una carpeta (o un conjunt de fitxers) del Drive
//
// Cos: { pregunta: string (≤2000), carpetaId?: string, nodeIds?: string[] }
// Resposta: { resposta, fonts: [{ n, nodeId, nom, idx, fragment }] }
//
// Abast: subarbre de la carpeta (o dels nodes indicats), sense paperera i
// filtrat per canView. Recuperació: cosinus sobre els DriveChunk de l'abast.
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { errorResponse } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { getNodesAccess } from "@/lib/drive-access";
import { getSubtree } from "@/lib/drive-tree";
import { generateEmbedding } from "@/lib/embeddings";
import { searchChunks } from "@/lib/drive-chunks-index";
import { askDriveLlm, buildAskPrompt, liveFileIdsInSubtree } from "@/lib/drive-ask";
import { allowTextProcessing } from "@/lib/drive-classificacio";
import { allowExternalAIForNodes } from "@/lib/drive-classificacio-server";

const MAX_PREGUNTA = 2000;
const MAX_NODE_IDS = 200;
/** Fitxers màxims dins l'abast (subarbres enormes es trunquen). */
const MAX_SCOPE_FILES = 5000;
/** Fragments recuperats per al context del LLM. */
const TOP_K = 8;
/** Mida del fragment retornat a la UI com a vista prèvia. */
const FRAGMENT_PREVIEW = 400;

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive.ia", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  // Cada pregunta és un embedding + una crida al LLM: límit per usuari
  const rl = checkRateLimit(`drive-ask:${session.user.id}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa preguntes. Torna-ho a provar d'aquí a uns minuts.", "RATE_LIMITED", 429);

  let body: { pregunta?: unknown; carpetaId?: unknown; nodeIds?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  const pregunta = typeof body?.pregunta === "string" ? body.pregunta.trim() : "";
  if (!pregunta) return errorResponse("Pregunta requerida", "VALIDATION_ERROR", 400);
  if (pregunta.length > MAX_PREGUNTA) {
    return errorResponse("La pregunta és massa llarga (màxim 2.000 caràcters)", "VALIDATION_ERROR", 400);
  }

  const carpetaId = typeof body.carpetaId === "string" && body.carpetaId ? body.carpetaId : null;
  let nodeIds: string[] = [];
  if (body.nodeIds !== undefined) {
    if (!Array.isArray(body.nodeIds) || body.nodeIds.some((x) => typeof x !== "string" || !x)) {
      return errorResponse("nodeIds ha de ser una llista d'identificadors", "VALIDATION_ERROR", 400);
    }
    nodeIds = Array.from(new Set(body.nodeIds as string[]));
    if (nodeIds.length > MAX_NODE_IDS) {
      return errorResponse(`Com a màxim ${MAX_NODE_IDS} elements`, "VALIDATION_ERROR", 400);
    }
  }
  const roots = Array.from(new Set([...(carpetaId ? [carpetaId] : []), ...nodeIds]));
  if (!roots.length) return errorResponse("Cal indicar una carpeta o uns fitxers", "VALIDATION_ERROR", 400);

  // ── Abast: arrels visibles → subarbre viu → fitxers visibles ────────────────
  const rootAccess = await getNodesAccess(session.user, roots);
  const visibleRoots = roots.filter((id) => rootAccess.get(id)?.canView);
  if (!visibleRoots.length) return errorResponse("No trobat", "NOT_FOUND", 404);

  const tree = await getSubtree(visibleRoots);
  let fileIds = liveFileIdsInSubtree(tree, visibleRoots).slice(0, MAX_SCOPE_FILES);
  if (fileIds.length) {
    const acc = await getNodesAccess(session.user, fileIds);
    // SECRET mai no s'usa com a font (ni text ni fragments)
    fileIds = fileIds.filter((id) => acc.get(id)?.canView && allowTextProcessing(acc.get(id)!.classificacio));
  }

  const auditBase = {
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_IA_ASK" as const,
    resource: "DriveNode",
    resourceId: carpetaId ?? visibleRoots[0],
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  };

  if (!fileIds.length) {
    return errorResponse("No hi ha fitxers en aquesta carpeta.", "NOT_FOUND", 404);
  }

  // ── Recuperació ─────────────────────────────────────────────────────────────
  let queryVec: number[];
  try {
    queryVec = await generateEmbedding(pregunta);
  } catch (err) {
    logger.error({ err }, "[drive-ask] Error generant l'embedding de la pregunta");
    return errorResponse("El servei d'IA no està disponible", "BAD_GATEWAY", 502);
  }

  const top = await searchChunks(fileIds, queryVec, TOP_K);
  if (!top.length) {
    return errorResponse(
      "Cap document d'aquesta carpeta té contingut indexat. Reprocessa els fitxers amb IA primer.",
      "NOT_FOUND",
      404
    );
  }

  const nodes = await prisma.driveNode.findMany({
    where: { id: { in: Array.from(new Set(top.map((t) => t.nodeId))) } },
    select: { id: true, nom: true },
  });
  const nomById = new Map(nodes.map((n) => [n.id, n.nom]));
  const fonts = top.map((t, i) => ({
    n: i + 1,
    nodeId: t.nodeId,
    nom: nomById.get(t.nodeId) ?? "(sense nom)",
    idx: t.idx,
    text: t.text,
  }));

  // ── Generació ───────────────────────────────────────────────────────────────
  let resposta: string;
  try {
    // Fonts CONFIDENCIAL/SECRET → només LLM local (Ollama)
    const localOnly = !(await allowExternalAIForNodes(fonts.map((f) => f.nodeId)));
    resposta = await askDriveLlm(buildAskPrompt(pregunta, fonts), { localOnly });
  } catch (err) {
    logger.error({ err }, "[drive-ask] Error del LLM");
    await audit({ ...auditBase, outcome: "FAILURE", severity: "WARN", details: { scopeFiles: fileIds.length, error: "llm" } });
    return errorResponse("Error processant la pregunta", "BAD_GATEWAY", 502);
  }
  if (!resposta) return errorResponse("No s'ha pogut obtenir resposta", "BAD_GATEWAY", 502);

  await audit({
    ...auditBase,
    outcome: "SUCCESS",
    severity: "INFO",
    details: {
      scopeFiles: fileIds.length,
      nodeIds: nodeIds.length ? nodeIds.length : undefined,
      preguntaLen: pregunta.length,
      fonts: fonts.map((f) => f.nodeId),
    },
  });

  return Response.json({
    resposta,
    fonts: fonts.map((f) => ({
      n: f.n,
      nodeId: f.nodeId,
      nom: f.nom,
      idx: f.idx,
      fragment: f.text.length > FRAGMENT_PREVIEW ? `${f.text.slice(0, FRAGMENT_PREVIEW)}…` : f.text,
    })),
  });
}
