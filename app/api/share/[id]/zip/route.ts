// POST /api/share/[id]/zip
// Genera un ZIP amb els fitxers seleccionats d'una carpeta compartida públicament.
// Body: { nodeIds: string[] } — IDs de fitxers a incloure (tots han de ser descendents)
// Si nodeIds és buit → inclou tots els fitxers de la carpeta arrel (recursivament).

import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { getSubtree } from "@/lib/drive-tree";
import { buildZipResponse, type ZipEntry } from "@/lib/drive-zip";
import { filterPublicShareable, publicShareBlocked } from "@/lib/drive-classificacio-server";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, audit } from "@/lib/audit-logger";
import { liveSubtreeIds, shareRateKey } from "@/lib/drive-share-access";
import {
  watermarkedNodeIds, zipEntryTransform, checkZipWatermarkable, publicShareDelivery,
} from "@/lib/drive-watermark-server";
import { shareGate } from "@/lib/drive-embargo";
import { recordShareDownload } from "@/lib/drive-share-stats";

/**
 * Recull tots els fitxers (no eliminats) sota les carpetes/fitxers indicats amb
 * 1 sola query (CTE). Els fitxers dins de subcarpetes eliminades s'ometen.
 * `rootPrefix(rootId)` indica el prefix de ruta dins el ZIP per a cada arrel.
 */
async function collectFiles(
  rootIds: string[],
  rootPrefix: (rootId: string, nom: string, tipus: string) => string
): Promise<(ZipEntry & { nodeId: string })[]> {
  const rows = await getSubtree(rootIds);
  const noms = new Map<string, string>();
  const nodes = await prisma.driveNode.findMany({
    where: { id: { in: rows.map((r) => r.id) } },
    select: { id: true, nom: true, encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true },
  });
  for (const n of nodes) noms.set(n.id, n.nom);
  const encById = new Map(nodes.map((n) => [n.id, n]));
  // Etiqueta de confidencialitat: CONFIDENCIAL/SECRET mai per enllaç públic
  const shareable = await filterPublicShareable(rows.filter((r) => r.tipus === "FITXER").map((r) => r.id));

  const byParent = new Map<string, typeof rows>();
  for (const r of rows) {
    if (!r.parentId) continue;
    const list = byParent.get(r.parentId) ?? [];
    list.push(r);
    byParent.set(r.parentId, list);
  }

  const result: (ZipEntry & { nodeId: string })[] = [];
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
      if (row.rutaFisica && shareable.has(row.id)) {
        result.push({ path: prefix || nom, rutaFisica: row.rutaFisica, encryption: encById.get(row.id), nodeId: row.id });
      }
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

  // SEC-004: generar un ZIP és car (CPU + E/S de tota la carpeta): 3 per minut per IP + enllaç
  const ip = getClientIp(req) ?? "unknown";
  const rl = checkRateLimit(shareRateKey("share-zip", ip, id), 3, 60_000);
  if (!rl.allowed) {
    return errorResponse("Massa peticions. Torna a intentar-ho més tard.", "RATE_LIMITED", 429);
  }

  // Valida token
  const share = await prisma.driveShare.findUnique({
    where: { token: id },
    include: { node: { select: { id: true, nom: true, tipus: true, eliminat: true } } },
  });

  // Les sol·licituds de fitxers (NOMES_PUJADA) mai no donen accés de lectura
  if (!share || share.tipus !== "PUBLIC" || share.permis === "NOMES_PUJADA" || share.node.eliminat) {
    await audit({
      action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode",
      details: { reason: "TOKEN_INVALID_O_ELIMINAT", anonymous: true, via: "zip" },
      outcome: "FAILURE", severity: "WARN", ipAddress: ip,
    }).catch(() => null);
    return errorResponse("Link no vàlid", "NOT_FOUND", 404);
  }
  if (share.expiresAt && share.expiresAt < new Date()) {
    await audit({
      action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode", resourceId: share.nodeId,
      details: { reason: "CADUCAT", anonymous: true, via: "zip" },
      outcome: "FAILURE", severity: "WARN", ipAddress: ip,
    }).catch(() => null);
    return errorResponse("Link caducat", "GONE", 410);
  }
  const embargat = shareGate(req, share, "ZIP");
  if (embargat) return embargat;
  if (share.node.tipus !== "CARPETA") {
    return errorResponse("Aquest node no és una carpeta", "BAD_REQUEST", 400);
  }
  const blocked = await publicShareBlocked(share.node.id, req, { shareId: share.id, step: "zip" });
  if (blocked) return blocked;

  let body: { nodeIds?: unknown } = {};
  try { body = await req.json(); } catch { /* body buida → tots els fitxers */ }

  const rootId = share.node.id;
  const nodeIds = body?.nodeIds;
  if (nodeIds !== undefined && (!Array.isArray(nodeIds) || nodeIds.length > 500 || !nodeIds.every((n) => typeof n === "string"))) {
    return errorResponse("nodeIds invàlid", "VALIDATION_ERROR", 400);
  }

  let files: (ZipEntry & { nodeId: string })[];
  if (!nodeIds?.length) {
    // Tots els fitxers recursivament (sense la carpeta arrel com a prefix)
    files = await collectFiles([rootId], () => "");
  } else {
    // Fitxers/carpetes seleccionats — validar que tots són descendents vius (no a la paperera)
    // amb 1 sola query de subarbre en lloc de N consultes d'avantpassats
    const ids = Array.from(new Set(nodeIds as string[]));
    const allowed = await liveSubtreeIds(rootId);
    if (!ids.every((nid) => allowed.has(nid))) {
      return errorResponse("Node no autoritzat", "FORBIDDEN", 403);
    }
    // Les carpetes seleccionades s'inclouen recursivament amb el seu nom com a prefix
    files = await collectFiles(ids, (id, nom, tipus) => (id === rootId ? "" : tipus === "CARPETA" ? nom : ""));
  }

  if (!files.length) {
    return errorResponse("Cap fitxer per descarregar", "NOT_FOUND", 404);
  }

  await audit({
    action: "DRIVE_SHARE_ACCESS",
    resource: "DriveNode",
    resourceId: share.nodeId,
    details: { shareId: share.id, anonymous: true, via: "zip", fitxers: files.length },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: ip,
  }).catch(() => null);

  // Marca d'aigua (flag heretat, DRIVE_WATERMARK_PUBLIC_SHARES o polítiques): còpies traçables via ZIP
  const wmIds = await watermarkedNodeIds(files.map((f) => f.nodeId), { publicShare: true });
  if (wmIds.size) {
    const meta = await prisma.driveNode.findMany({
      where: { id: { in: Array.from(wmIds) } },
      select: { id: true, nom: true, mimetype: true, encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true },
    });
    const byId = new Map(meta.map((n) => [n.id, { id: n.id, nom: n.nom, mimetype: n.mimetype, encryption: n }]));
    const refusal = await checkZipWatermarkable(
      files.filter((f) => byId.has(f.nodeId)).map((f) => ({ node: byId.get(f.nodeId)!, rutaFisica: f.rutaFisica }))
    );
    if (refusal) return refusal;
    const delivery = publicShareDelivery(share.id, req, { nodeId: share.nodeId, via: "ZIP" });
    files = files.map((f) => {
      const node = byId.get(f.nodeId);
      return node ? { ...f, transform: zipEntryTransform(node, delivery) ?? undefined } : f;
    });
  }
  void recordShareDownload(req, { shareId: share.id, nodeId: share.nodeId, via: "ZIP" });

  // ZIP en streaming (sense carregar-ho tot en memòria), rutes sanititzades i úniques
  return buildZipResponse(files, `${share.node.nom}.zip`);
}
