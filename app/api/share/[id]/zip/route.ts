// POST /api/share/[id]/zip
// Genera un ZIP amb els fitxers seleccionats d'una carpeta compartida públicament.
// Body: { nodeIds: string[] } — IDs de fitxers a incloure (tots han de ser descendents)
// Si nodeIds és buit → inclou tots els fitxers de la carpeta arrel (recursivament).

import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { getSubtree, isDescendantOf } from "@/lib/drive-tree";
import { buildZipResponse, type ZipEntry } from "@/lib/drive-zip";

/**
 * Recull tots els fitxers (no eliminats) sota les carpetes/fitxers indicats amb
 * 1 sola query (CTE). Els fitxers dins de subcarpetes eliminades s'ometen.
 * `rootPrefix(rootId)` indica el prefix de ruta dins el ZIP per a cada arrel.
 */
async function collectFiles(
  rootIds: string[],
  rootPrefix: (rootId: string, nom: string, tipus: string) => string
): Promise<ZipEntry[]> {
  const rows = await getSubtree(rootIds);
  const noms = new Map<string, string>();
  const nodes = await prisma.driveNode.findMany({
    where: { id: { in: rows.map((r) => r.id) } },
    select: { id: true, nom: true },
  });
  for (const n of nodes) noms.set(n.id, n.nom);

  const byParent = new Map<string, typeof rows>();
  for (const r of rows) {
    if (!r.parentId) continue;
    const list = byParent.get(r.parentId) ?? [];
    list.push(r);
    byParent.set(r.parentId, list);
  }

  const result: ZipEntry[] = [];
  const seen = new Set<string>();
  const queue: { row: (typeof rows)[number]; prefix: string }[] = rows
    .filter((r) => rootIds.includes(r.id))
    .map((r) => ({ row: r, prefix: rootPrefix(r.id, noms.get(r.id) ?? "", r.tipus) }));
  while (queue.length) {
    const { row, prefix } = queue.shift()!;
    if (seen.has(row.id) || row.eliminat) continue;
    seen.add(row.id);
    const nom = noms.get(row.id) ?? row.id;
    if (row.tipus === "FITXER") {
      if (row.rutaFisica) result.push({ path: prefix || nom, rutaFisica: row.rutaFisica });
    } else {
      for (const child of byParent.get(row.id) ?? []) {
        const childNom = noms.get(child.id) ?? child.id;
        queue.push({ row: child, prefix: prefix ? `${prefix}/${childNom}` : childNom });
      }
    }
  }
  return result;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // Valida token
  const share = await prisma.driveShare.findUnique({
    where: { token: id },
    include: { node: { select: { id: true, nom: true, tipus: true, eliminat: true } } },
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

  let body: { nodeIds?: unknown } = {};
  try { body = await req.json(); } catch { /* body buida → tots els fitxers */ }

  const rootId = share.node.id;
  const nodeIds = body?.nodeIds;
  if (nodeIds !== undefined && (!Array.isArray(nodeIds) || nodeIds.length > 500 || !nodeIds.every((n) => typeof n === "string"))) {
    return errorResponse("nodeIds invàlid", "VALIDATION_ERROR", 400);
  }

  let files: ZipEntry[];
  if (!nodeIds?.length) {
    // Tots els fitxers recursivament (sense la carpeta arrel com a prefix)
    files = await collectFiles([rootId], () => "");
  } else {
    // Fitxers/carpetes seleccionats — validar que tots són descendents
    const ids = Array.from(new Set(nodeIds as string[]));
    for (const nid of ids) {
      if (!(await isDescendantOf(rootId, nid))) {
        return errorResponse("Node no autoritzat", "FORBIDDEN", 403);
      }
    }
    // Les carpetes seleccionades s'inclouen recursivament amb el seu nom com a prefix
    files = await collectFiles(ids, (id, nom, tipus) => (id === rootId ? "" : tipus === "CARPETA" ? nom : ""));
  }

  if (!files.length) {
    return errorResponse("Cap fitxer per descarregar", "NOT_FOUND", 404);
  }

  // ZIP en streaming (sense carregar-ho tot en memòria), rutes sanititzades i úniques
  return buildZipResponse(files, `${share.node.nom}.zip`);
}
