// POST /api/drive/duplicats/backfill — calcula el SHA-256 dels fitxers antics
// (sha256 = null) per lots, perquè apareguin a la detecció de duplicats.
// Només administració del sistema. Cos opcional: { after?: string (cursor), batch?: 1..100 }
// Resposta: { processats, errors, seguent: string|null } (cursor del lot següent; null = acabat)
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { hashAndStoreNode } from "@/lib/drive-hash";
import { pendingHashBatch } from "@/lib/drive-duplicats";

const DEFAULT_BATCH = 25;

export async function POST(req: NextRequest) {
  const perm = await checkPermission("admin.sistema", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  if (session.user.role !== "ADMIN") return errorResponse("Només administradors", "FORBIDDEN", 403);

  // Cada lot llegeix fitxers sencers del disc: E/S acotada
  const rl = checkRateLimit(`drive-hash-backfill:${session.user.id}`, 60, 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar d'aquí a un moment.", "RATE_LIMITED", 429);

  let body: { after?: unknown; batch?: unknown } = {};
  try { body = (await req.json()) ?? {}; } catch { /* cos buit: primer lot */ }
  const after = typeof body.after === "string" && body.after.length <= 100 ? body.after : null;
  const batch = typeof body.batch === "number" && Number.isInteger(body.batch) && body.batch >= 1 && body.batch <= 100
    ? body.batch : DEFAULT_BATCH;

  const nodes = await pendingHashBatch(after, batch);
  for (const n of nodes) {
    // hashAndStoreNode no llença: si el fitxer no hi és, el node queda sense hash
    // i el cursor el salta (no es torna a intentar en aquesta passada)
    await hashAndStoreNode(n.id, n.rutaFisica!);
  }
  const ids = nodes.map((n) => n.id);
  const stillNull = ids.length
    ? await prisma.driveNode.count({ where: { id: { in: ids }, sha256: null } })
    : 0;
  const seguent = nodes.length === batch ? nodes[nodes.length - 1].id : null;
  const pendents = seguent ? (await pendingHashBatch(seguent, 1)).length > 0 : false;

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_UPDATE",
    resource: "DriveNode",
    details: { operation: "backfill_sha256", processats: ids.length - stillNull, errors: stillNull },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ processats: ids.length - stillNull, errors: stillNull, seguent: pendents ? seguent : null });
}
