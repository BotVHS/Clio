// GET /api/share/[id]/browse?parentId=...
// Llista el contingut d'una carpeta compartida públicament (sense login).
// Si parentId és buit → llista la carpeta arrel del share.
// Si parentId és indicat → valida que és descendent de l'arrel i llista els seus fills.

import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/audit-logger";
import { isLiveDescendantOf } from "@/lib/drive-share-access";
import { PUBLIC_LISTABLE, publicShareBlocked } from "@/lib/drive-classificacio-server";
import { shareGate } from "@/lib/drive-embargo";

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

  // Les sol·licituds de fitxers (NOMES_PUJADA) mai no donen accés de lectura
  if (!share || share.tipus !== "PUBLIC" || share.permis === "NOMES_PUJADA" || share.node.eliminat) {
    return errorResponse("Link no vàlid", "NOT_FOUND", 404);
  }
  if (share.expiresAt && share.expiresAt < new Date()) {
    return errorResponse("Link caducat", "GONE", 410);
  }
  const embargat = shareGate(req, share, "BROWSE");
  if (embargat) return embargat;
  if (share.node.tipus !== "CARPETA") {
    return errorResponse("Aquest node no és una carpeta", "BAD_REQUEST", 400);
  }

  const rootId = share.node.id;
  // Etiqueta de confidencialitat: carpeta CONFIDENCIAL/SECRET → l'enllaç deixa de funcionar
  const blocked = await publicShareBlocked(rootId, req, { shareId: share.id, step: "browse" });
  if (blocked) return blocked;

  // Si s'indica parentId, ha de ser descendent de l'arrel
  let listParentId = rootId;
  if (parentId && parentId !== rootId) {
    const valid = await isLiveDescendantOf(rootId, parentId);
    if (!valid) return errorResponse("Carpeta no autoritzada", "FORBIDDEN", 403);
    const blockedSub = await publicShareBlocked(parentId, req, { shareId: share.id, step: "browse" });
    if (blockedSub) return blockedSub;
    // No llistar carpetes a la paperera (ni fitxers) encara que siguin descendents
    const target = await prisma.driveNode.findUnique({
      where: { id: parentId },
      select: { tipus: true, eliminat: true },
    });
    if (!target || target.eliminat || target.tipus !== "CARPETA") {
      return errorResponse("Carpeta no trobada", "NOT_FOUND", 404);
    }
    listParentId = parentId;
  }

  // SEC-025: Paginació per evitar DoS amb carpetes de milers de fitxers
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const PAGE_SIZE = 100;

  const children = await prisma.driveNode.findMany({
    // Els fills amb etiqueta explícita CONFIDENCIAL/SECRET no es mostren
    where: { parentId: listParentId, eliminat: false, ...PUBLIC_LISTABLE },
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
      _count: { select: { fills: { where: { eliminat: false } } } },
    },
  });

  return Response.json({
    root: { id: rootId, nom: share.node.nom },
    parentId: listParentId,
    page,
    pageSize: PAGE_SIZE,
    // thumbPath és una ruta interna del disc: no s'exposa a usuaris anònims
    children: children.map(({ thumbPath, ...c }) => ({
      ...c,
      mida: c.mida?.toString() ?? null,
      hasThumb: !!thumbPath,
    })),
  });
}
