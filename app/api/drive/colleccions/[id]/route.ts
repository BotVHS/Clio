// GET    /api/drive/colleccions/[id] — pròpia o compartida
// PATCH  /api/drive/colleccions/[id] — només el propietari
// DELETE /api/drive/colleccions/[id] — només el propietari
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { hasPermission } from "@/lib/permissions";
import { colleccioPatchSchema } from "@/lib/drive-colleccions-core";
import { COLLECCIO_SELECT, getReadableColleccio, serializeColleccio } from "@/lib/drive-colleccions";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  const c = await getReadableColleccio(perm.session.user.id, id);
  if (!c) return errorResponse("Col·lecció no trobada", "NOT_FOUND", 404);
  return Response.json(serializeColleccio(c, perm.session.user.id));
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const rl = checkRateLimit(`drive:colleccions:write:${session.user.id}`, 30, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const existing = await prisma.driveColleccio.findUnique({ where: { id }, select: { ownerId: true, compartida: true } });
  // Les compartides d'altres són de només lectura; les alienes no compartides no existeixen
  if (!existing || (existing.ownerId !== session.user.id && !existing.compartida)) {
    return errorResponse("Col·lecció no trobada", "NOT_FOUND", 404);
  }
  if (existing.ownerId !== session.user.id) return errorResponse("Només el propietari la pot modificar", "FORBIDDEN", 403);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const parsed = colleccioPatchSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const input = parsed.data;

  if (input.compartida === true && !existing.compartida &&
      !(await hasPermission(session.user.id, session.user.role, "drive", "EDIT"))) {
    return errorResponse("Sense permisos per compartir col·leccions", "FORBIDDEN", 403);
  }

  const updated = await prisma.driveColleccio.update({
    where: { id },
    data: {
      ...(input.nom !== undefined ? { nom: input.nom } : {}),
      ...(input.icona !== undefined ? { icona: input.icona } : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(input.regles !== undefined ? { regles: input.regles } : {}),
      ...(input.compartida !== undefined ? { compartida: input.compartida } : {}),
      ...(input.ordre !== undefined ? { ordre: input.ordre } : {}),
    },
    select: COLLECCIO_SELECT,
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_COLLECCIO_UPDATE",
    resource: "DriveColleccio",
    resourceId: id,
    details: { camps: Object.keys(input), compartida: updated.compartida },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json(serializeColleccio(updated, session.user.id));
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const existing = await prisma.driveColleccio.findUnique({ where: { id }, select: { ownerId: true, compartida: true } });
  if (!existing || (existing.ownerId !== session.user.id && !existing.compartida)) {
    return errorResponse("Col·lecció no trobada", "NOT_FOUND", 404);
  }
  if (existing.ownerId !== session.user.id) return errorResponse("Només el propietari la pot eliminar", "FORBIDDEN", 403);

  await prisma.driveColleccio.delete({ where: { id } });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_COLLECCIO_DELETE",
    resource: "DriveColleccio",
    resourceId: id,
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true });
}
