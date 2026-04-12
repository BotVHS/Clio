// GET /api/share/[id]/browse?parentId=...
// Llista el contingut d'una carpeta compartida públicament (sense login).
// Si parentId és buit → llista la carpeta arrel del share.
// Si parentId és indicat → valida que és descendent de l'arrel i llista els seus fills.

import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/audit-logger";

/** Comprova recursivament que targetId és descendent de rootId. */
async function isDescendantOf(rootId: string, targetId: string): Promise<boolean> {
  if (rootId === targetId) return true;
  let currentId: string | null = targetId;
  const visited = new Set<string>();
  while (currentId) {
    if (currentId === rootId) return true;
    if (visited.has(currentId)) break;
    visited.add(currentId);
    const n = await prisma.driveNode.findUnique({
      where: { id: currentId },
      select: { parentId: true },
    });
    currentId = n?.parentId ?? null;
  }
  return false;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // SEC-004: Rate limiting per IP — 30 req/minut en endpoints públics sense autenticació
  const ip = getClientIp(req) ?? "unknown";
  const rl = checkRateLimit(`share-browse:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return errorResponse("Massa peticions. Torna a intentar-ho més tard.", "RATE_LIMITED", 429);
  }

  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const parentId = searchParams.get("parentId");

  // Valida el token
  const share = await prisma.driveShare.findUnique({
    where: { token: id },
    include: {
      node: {
        select: { id: true, nom: true, tipus: true, eliminat: true },
      },
    },
  });

  if (!share || share.tipus !== "PUBLIC" || share.node.eliminat) {
    return errorResponse("Link no vàlid", "NOT_FOUND", 404);
  }
  if (share.expiresAt && share.expiresAt < new Date()) {
    return errorResponse("Link caducat", "GONE", 410);
  }
  if (share.node.tipus !== "CARPETA") {
    return errorResponse("Aquest node no és una carpeta", "BAD_REQUEST", 400);
  }

  const rootId = share.node.id;

  // Si s'indica parentId, ha de ser descendent de l'arrel
  let listParentId = rootId;
  if (parentId && parentId !== rootId) {
    const valid = await isDescendantOf(rootId, parentId);
    if (!valid) return errorResponse("Carpeta no autoritzada", "FORBIDDEN", 403);
    listParentId = parentId;
  }

  // SEC-025: Paginació per evitar DoS amb carpetes de milers de fitxers
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const PAGE_SIZE = 100;

  const children = await prisma.driveNode.findMany({
    where: { parentId: listParentId, eliminat: false },
    orderBy: [{ tipus: "asc" }, { nom: "asc" }],
    take: PAGE_SIZE,
    skip: (page - 1) * PAGE_SIZE,
    select: {
      id: true,
      nom: true,
      tipus: true,
      mimetype: true,
      mida: true,
      updatedAt: true,
      thumbPath: true,
      _count: { select: { fills: true } },
    },
  });

  return Response.json({
    root: { id: rootId, nom: share.node.nom },
    parentId: listParentId,
    page,
    pageSize: PAGE_SIZE,
    children: children.map((c) => ({
      ...c,
      mida: c.mida?.toString() ?? null,
    })),
  });
}
