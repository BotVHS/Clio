// POST /api/share/[id]/zip
// Genera un ZIP amb els fitxers seleccionats d'una carpeta compartida públicament.
// Body: { nodeIds: string[] } — IDs de fitxers a incloure (tots han de ser descendents)
// Si nodeIds és buit → inclou tots els fitxers de la carpeta arrel (recursivament).

import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { readFile } from "@/lib/drive-storage";
import JSZip from "jszip";

/** Recull tots els fitxers recursivament sota un parentId. */
async function collectFiles(
  parentId: string,
  prefix: string,
  result: { path: string; rutaFisica: string; nom: string }[]
) {
  const children = await prisma.driveNode.findMany({
    where: { parentId, eliminat: false },
    select: { id: true, nom: true, tipus: true, rutaFisica: true },
  });

  for (const child of children) {
    if (child.tipus === "FITXER" && child.rutaFisica) {
      result.push({
        path: prefix ? `${prefix}/${child.nom}` : child.nom,
        rutaFisica: child.rutaFisica,
        nom: child.nom,
      });
    } else if (child.tipus === "CARPETA") {
      await collectFiles(
        child.id,
        prefix ? `${prefix}/${child.nom}` : child.nom,
        result
      );
    }
  }
}

/** Comprova que targetId és descendent de rootId. */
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

  let body: { nodeIds?: string[] } = {};
  try { body = await req.json(); } catch { /* body buida → tots els fitxers */ }

  const rootId = share.node.id;
  const files: { path: string; rutaFisica: string; nom: string }[] = [];

  if (!body.nodeIds?.length) {
    // Tots els fitxers recursivament
    await collectFiles(rootId, "", files);
  } else {
    // Fitxers seleccionats — validar que tots són descendents
    for (const nid of body.nodeIds) {
      const valid = nid === rootId || await isDescendantOf(rootId, nid);
      if (!valid) return errorResponse(`Node no autoritzat: ${nid}`, "FORBIDDEN", 403);

      const node = await prisma.driveNode.findUnique({
        where: { id: nid },
        select: { nom: true, rutaFisica: true, tipus: true, eliminat: true },
      });
      if (node && node.tipus === "FITXER" && node.rutaFisica && !node.eliminat) {
        files.push({ path: node.nom, rutaFisica: node.rutaFisica, nom: node.nom });
      }
    }
  }

  if (!files.length) {
    return errorResponse("Cap fitxer per descarregar", "NOT_FOUND", 404);
  }

  // Genera el ZIP
  const zip = new JSZip();
  for (const f of files) {
    try {
      const buffer = await readFile(f.rutaFisica);
      zip.file(f.path, buffer);
    } catch {
      // Salta fitxers no disponibles
    }
  }

  const zipBuffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  const zipName = encodeURIComponent(`${share.node.nom}.zip`);

  return new Response(zipBuffer as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename*=UTF-8''${zipName}`,
      "Content-Length": zipBuffer.length.toString(),
    },
  });
}
