// PATCH/DELETE /api/drive/vigilancies/[id] — només les vigilàncies pròpies
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { generateEmbedding } from "@/lib/embeddings";
import { parseVigilanciaInput } from "@/lib/drive-vigilancies-core";
import { recentCoincidencies, serializeVigilancia, vigilanciaSelect } from "@/lib/drive-vigilancies-api";

async function findOwn(id: string, userId: string) {
  return prisma.driveVigilancia.findFirst({ where: { id, userId }, select: { id: true, consulta: true } });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive-vigilancia:${session.user.id}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa canvis en poc temps. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { id } = await params;
  const own = await findOwn(id, session.user.id);
  if (!own) return errorResponse("No trobat", "NOT_FOUND", 404);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const input = parseVigilanciaInput(body, true);
  if (!input.ok) return errorResponse(input.error, "VALIDATION_ERROR", 400);
  const { consulta, llindar, filtres, actiu } = input.value;

  const data: Prisma.DriveVigilanciaUpdateInput = {};
  if (llindar !== undefined) data.llindar = llindar;
  if (actiu !== undefined) data.actiu = actiu;
  if (filtres !== undefined) data.filtres = filtres ? (filtres as Prisma.InputJsonValue) : Prisma.DbNull;
  if (consulta !== undefined && consulta !== own.consulta) {
    try {
      const embedding = await generateEmbedding(consulta);
      if (!embedding?.length) throw new Error("embedding buit");
      data.consulta = consulta;
      data.embedding = embedding as unknown as Prisma.InputJsonValue;
    } catch {
      return errorResponse("No s'ha pogut analitzar la consulta (servei d'IA no disponible)", "AI_UNAVAILABLE", 503);
    }
  }

  const row = await prisma.driveVigilancia.update({ where: { id }, data, select: vigilanciaSelect });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_VIGILANCIA_UPDATE",
    resource: "DriveVigilancia",
    resourceId: id,
    details: { canvis: Object.keys(data).join(",") },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  const recents = await recentCoincidencies(session.user, [id]);
  return Response.json(serializeVigilancia(row, recents.get(id) ?? []));
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  const own = await findOwn(id, session.user.id);
  if (!own) return errorResponse("No trobat", "NOT_FOUND", 404);

  await prisma.driveVigilancia.delete({ where: { id } });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_VIGILANCIA_DELETE",
    resource: "DriveVigilancia",
    resourceId: id,
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true });
}
