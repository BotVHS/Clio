// POST /api/drive/suggest-folder — suggereix una carpeta per a un fitxer basat en el contingut
// (la lògica és a lib/drive-folder-suggest, compartida amb el suggeriment en segon pla)
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { getCandidateFolders, suggestFolder } from "@/lib/drive-folder-suggest";
import { getNodeAccess } from "@/lib/drive-access";
import { allowExternalAI, policyMessage } from "@/lib/drive-classificacio";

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
    select: { nom: true, resumIA: true, paraulesClauIA: true, parentId: true, ownerId: true, eliminat: true },
  });

  if (!node || node.eliminat) return errorResponse("No trobat", "NOT_FOUND", 404);
  // Regla única (lib/drive-access): cal poder veure el fitxer. Sense accés → 404.
  const access = await getNodeAccess(session.user, nodeId);
  if (!access.canView) {
    return errorResponse("No trobat", "NOT_FOUND", 404);
  }

  // Etiqueta CONFIDENCIAL/SECRET: el resum no pot sortir cap a una IA externa
  if (process.env.ANTHROPIC_API_KEY && !allowExternalAI(access.classificacio)) {
    return Response.json({ suggestion: null, reason: policyMessage("EXTERNAL_AI", access.classificacio) });
  }
  const ctx = { nom: node.nom, resumIA: node.resumIA, paraulesClau: node.paraulesClauIA ?? [] };
  if (!ctx.resumIA && !ctx.paraulesClau.length) {
    return Response.json({ suggestion: null, reason: "Sense prou context IA" });
  }

  // Carpetes de l'usuari que pot editar (sense la carpeta on ja és el fitxer)
  const folders = await getCandidateFolders(session.user, [node.parentId]);
  return Response.json(await suggestFolder(ctx, folders));
}
