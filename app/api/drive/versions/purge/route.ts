// POST /api/drive/versions/purge — esborra definitivament les versions antigues
// Cos: { olderThanDays: number >= 1, all?: boolean (només admins) }
// Resposta: { deleted, freedBytes }
//
// Quota: les versions NO es comptabilitzen a DriveQuota (només la mida del fitxer
// actual: vegeu nodes/[id]/content i versions/[versionId]/restore), així que
// purgar-les no toca la quota.
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { deleteFile } from "@/lib/drive-storage";
import { parsePurgeBody } from "@/lib/drive-share-management";
import { getAllHeldNodeIds } from "@/lib/drive-retencio";

const BATCH = 1000;
const MAX_BATCHES = 50;

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive.eliminar", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const isAdmin = session.user.role === "ADMIN";

  const rl = checkRateLimit(`drive-version-purge:${session.user.id}`, 5, 10 * 60 * 1000);
  if (!rl.allowed) {
    return errorResponse("Massa peticions. Torna-ho a provar d'aquí a una estona.", "RATE_LIMITED", 429);
  }

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const parsed = parsePurgeBody(body);
  if (!parsed.ok) return errorResponse(parsed.error, "VALIDATION_ERROR", 400);
  const { olderThanDays, all } = parsed.value;
  if (all && !isAdmin) return errorResponse("Només un administrador pot purgar totes les versions", "FORBIDDEN", 403);

  const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000);
  const where = {
    createdAt: { lt: cutoff },
    ...(all ? {} : { node: { ownerId: session.user.id } }),
    nodeId: { notIn: await getAllHeldNodeIds() }, // retenció legal: mai es purguen
  };

  let deleted = 0;
  let freedBytes = BigInt(0);

  for (let i = 0; i < MAX_BATCHES; i++) {
    const versions = await prisma.driveVersion.findMany({
      where,
      select: { id: true, rutaFisica: true, mida: true },
      take: BATCH,
      orderBy: { createdAt: "asc" },
    });
    if (!versions.length) break;
    const ids = versions.map((v) => v.id);

    // Esborrar primer de la BD i després el disc (com purgeNodes): si el disc
    // falla només queden fitxers orfes, mai files apuntant a fitxers inexistents.
    const res = await prisma.driveVersion.deleteMany({ where: { id: { in: ids } } });
    deleted += res.count;

    // Rutes que encara referencien altres nodes/versions (p. ex. una versió
    // creada en restaurar apunta a l'antic fitxer actual) — no s'esborren.
    const sizeByPath = new Map<string, bigint>();
    for (const v of versions) if (v.rutaFisica) sizeByPath.set(v.rutaFisica, v.mida);
    const paths = Array.from(sizeByPath.keys());
    const stillUsed = new Set<string>();
    if (paths.length) {
      const [nodes, thumbs, others] = await Promise.all([
        prisma.driveNode.findMany({ where: { rutaFisica: { in: paths } }, select: { rutaFisica: true } }),
        prisma.driveNode.findMany({ where: { thumbPath: { in: paths } }, select: { thumbPath: true } }),
        prisma.driveVersion.findMany({ where: { rutaFisica: { in: paths } }, select: { rutaFisica: true } }),
      ]);
      for (const n of nodes) if (n.rutaFisica) stillUsed.add(n.rutaFisica);
      for (const n of thumbs) if (n.thumbPath) stillUsed.add(n.thumbPath);
      for (const v of others) stillUsed.add(v.rutaFisica);
    }
    const toUnlink = paths.filter((p) => !stillUsed.has(p));
    await Promise.all(toUnlink.map((p) => deleteFile(p).catch(() => null)));
    for (const p of toUnlink) freedBytes += sizeByPath.get(p) ?? BigInt(0);

    if (versions.length < BATCH) break;
  }

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_DELETE",
    resource: "DriveVersion",
    details: { op: "VERSION_PURGE", olderThanDays, all, deleted, freedBytes: freedBytes.toString() },
    outcome: "SUCCESS",
    severity: "WARN",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ deleted, freedBytes: Number(freedBytes) });
}
