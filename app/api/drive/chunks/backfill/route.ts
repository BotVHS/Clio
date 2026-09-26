// /api/drive/chunks/backfill — fragments RAG per als fitxers processats abans
// que existissin els DriveChunk (només administració del sistema).
//   GET  → estadístiques (fitxers amb text / amb fragments / pendents)
//   POST → encua (o, sense Redis, processa un lot petit inline) els pendents
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { embeddingsQueue, PRIORITY_BULK } from "@/lib/queue";
import { reindexNodeChunksFromDb } from "@/lib/drive-chunks-index";

// Sense cua (Redis no configurat): lot petit inline perquè la feature no quedi trencada en dev.
const FALLBACK_BATCH_SIZE = 5;
// Màxim de nodes encuats per crida (es pot tornar a cridar fins a 0 pendents).
const MAX_ENQUEUE = 5000;

// Text buit (""): l'extracció no ha trobat res i indexNodeChunks no hi crea cap
// fragment, així que el node es quedava "pendent" per sempre i, sense cua, el
// lot inline tornava a agafar sempre els mateixos nodes (el backfill no avançava).
const ambTextWhere: Prisma.DriveNodeWhereInput = {
  tipus: "FITXER",
  eliminat: false,
  textExtret: { not: null },
  NOT: { textExtret: "" },
};

const pendingWhere: Prisma.DriveNodeWhereInput = {
  ...ambTextWhere,
  chunks: { none: {} },
};

export async function GET() {
  const perm = await checkPermission("admin.sistema", "EDIT");
  if (!perm.ok) return perm.response;

  const [ambText, pendents] = await Promise.all([
    prisma.driveNode.count({ where: ambTextWhere }),
    prisma.driveNode.count({ where: pendingWhere }),
  ]);
  return Response.json({ ambText, ambFragments: ambText - pendents, pendents, queued: !!embeddingsQueue });
}

export async function POST(req: NextRequest) {
  const perm = await checkPermission("admin.sistema", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const pending = await prisma.driveNode.findMany({
    where: pendingWhere,
    select: { id: true },
    orderBy: { updatedAt: "desc" },
    take: embeddingsQueue ? MAX_ENQUEUE : FALLBACK_BATCH_SIZE,
  });

  let enqueued = 0;
  let done = 0;
  let errors = 0;
  if (embeddingsQueue) {
    if (pending.length) {
      await embeddingsQueue.addBulk(
        pending.map((n) => ({
          name: "drive-chunks",
          data: { model: "drive-chunks" as const, id: n.id },
          opts: { priority: PRIORITY_BULK, jobId: `drive-chunks-${n.id}` },
        }))
      );
    }
    enqueued = pending.length;
  } else {
    for (const { id } of pending) {
      try {
        await reindexNodeChunksFromDb(id);
        done++;
      } catch {
        errors++;
      }
    }
  }

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_IA_PROCESS",
    resource: "DriveChunk",
    details: { operation: "backfill_chunks", enqueued, done, errors },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ enqueued, done, errors, queued: !!embeddingsQueue });
}
