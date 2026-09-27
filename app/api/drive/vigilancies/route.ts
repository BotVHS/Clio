// GET/POST /api/drive/vigilancies — vigilàncies (consultes semàntiques guardades) de l'usuari
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { generateEmbedding } from "@/lib/embeddings";
import { logger } from "@/lib/logger";
import {
  DEFAULT_LLINDAR,
  MAX_VIGILANCIES_PER_USUARI,
  parseVigilanciaInput,
} from "@/lib/drive-vigilancies-core";
import { recentCoincidencies, serializeVigilancia, vigilanciaSelect } from "@/lib/drive-vigilancies-api";

export async function GET() {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rows = await prisma.driveVigilancia.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    select: vigilanciaSelect,
  });
  const recents = await recentCoincidencies(session.user, rows.map((r) => r.id));
  return Response.json({ vigilancies: rows.map((r) => serializeVigilancia(r, recents.get(r.id) ?? [])) });
}

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  // Cada vigilància genera un embedding (crida al model)
  const rl = checkRateLimit(`drive-vigilancia:${session.user.id}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa vigilàncies en poc temps. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const input = parseVigilanciaInput(body, false);
  if (!input.ok) return errorResponse(input.error, "VALIDATION_ERROR", 400);
  const { consulta, llindar, filtres, actiu } = input.value;

  const count = await prisma.driveVigilancia.count({ where: { userId: session.user.id } });
  if (count >= MAX_VIGILANCIES_PER_USUARI) {
    return errorResponse(`Com a màxim ${MAX_VIGILANCIES_PER_USUARI} vigilàncies per usuari`, "LIMIT_REACHED", 400);
  }

  let embedding: number[];
  try {
    embedding = await generateEmbedding(consulta!);
    if (!embedding?.length) throw new Error("embedding buit");
  } catch (err) {
    logger.error({ err: String(err) }, "[drive-vigilancies] Error generant l'embedding");
    return errorResponse("No s'ha pogut analitzar la consulta (servei d'IA no disponible)", "AI_UNAVAILABLE", 503);
  }

  const row = await prisma.driveVigilancia.create({
    data: {
      userId: session.user.id,
      consulta: consulta!,
      embedding: embedding as unknown as Prisma.InputJsonValue,
      filtres: filtres ? (filtres as Prisma.InputJsonValue) : undefined,
      llindar: llindar ?? DEFAULT_LLINDAR,
      actiu: actiu ?? true,
    },
    select: vigilanciaSelect,
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_VIGILANCIA_CREATE",
    resource: "DriveVigilancia",
    resourceId: row.id,
    details: { llindar: row.llindar, filtres: filtres ?? null },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json(serializeVigilancia(row), { status: 201 });
}
