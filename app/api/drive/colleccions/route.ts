// GET  /api/drive/colleccions — col·leccions pròpies + compartides per altres (només lectura)
// POST /api/drive/colleccions — crea una col·lecció pròpia
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { hasPermission } from "@/lib/permissions";
import { colleccioInputSchema } from "@/lib/drive-colleccions-core";
import {
  COLLECCIO_SELECT,
  MAX_COLLECCIONS_PER_USUARI,
  serializeColleccio,
} from "@/lib/drive-colleccions";

export const dynamic = "force-dynamic";

export async function GET() {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const userId = perm.session.user.id;

  const rows = await prisma.driveColleccio.findMany({
    where: { OR: [{ ownerId: userId }, { compartida: true }] },
    select: COLLECCIO_SELECT,
    orderBy: [{ ordre: "asc" }, { nom: "asc" }],
    take: 500,
  });
  return Response.json({
    meves: rows.filter((c) => c.ownerId === userId).map((c) => serializeColleccio(c, userId)),
    compartides: rows.filter((c) => c.ownerId !== userId).map((c) => serializeColleccio(c, userId)),
  });
}

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive:colleccions:write:${session.user.id}`, 30, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const parsed = colleccioInputSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const input = parsed.data;

  // Compartir amb tot l'equip és una acció d'edició del Drive
  if (input.compartida && !(await hasPermission(session.user.id, session.user.role, "drive", "EDIT"))) {
    return errorResponse("Sense permisos per compartir col·leccions", "FORBIDDEN", 403);
  }

  const count = await prisma.driveColleccio.count({ where: { ownerId: session.user.id } });
  if (count >= MAX_COLLECCIONS_PER_USUARI) {
    return errorResponse(`Màxim ${MAX_COLLECCIONS_PER_USUARI} col·leccions`, "LIMIT_REACHED", 400);
  }

  const created = await prisma.driveColleccio.create({
    data: {
      ownerId: session.user.id,
      nom: input.nom,
      icona: input.icona ?? null,
      color: input.color ?? null,
      regles: input.regles,
      compartida: input.compartida ?? false,
      ordre: input.ordre ?? count,
    },
    select: COLLECCIO_SELECT,
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_COLLECCIO_CREATE",
    resource: "DriveColleccio",
    resourceId: created.id,
    details: { compartida: created.compartida, regles: input.regles },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json(serializeColleccio(created, session.user.id), { status: 201 });
}
