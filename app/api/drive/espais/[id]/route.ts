// GET    /api/drive/espais/[id]         — espai (canView sobre l'arrel)
// GET    /api/drive/espais/[id]?tauler=1 — espai + dades del tauler
// PATCH  /api/drive/espais/[id]         — només ADMIN
// DELETE /api/drive/espais/[id]         — només ADMIN (treu l'espai; la carpeta es manté)
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  EspaiError,
  espaiPatchSchema,
  getEspaiDashboard,
  getEspaiForUser,
  serializeEspai,
  updateEspai,
} from "@/lib/drive-espais";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const found = await getEspaiForUser(session.user, id);
  if (!found) return errorResponse("Espai no trobat", "NOT_FOUND", 404);

  if (new URL(req.url).searchParams.get("tauler") === "1") {
    const rl = checkRateLimit(`drive:espais:tauler:${session.user.id}`, 60, 60_000);
    if (!rl.allowed) return errorResponse("Massa peticions. Espera un moment.", "RATE_LIMITED", 429);
    const data = await getEspaiDashboard(session.user, found.espai);
    return Response.json({
      ...data,
      canEdit: found.access.canEdit,
      canAdmin: session.user.role === "ADMIN",
    });
  }
  return Response.json({ ...serializeEspai(found.espai), canEdit: found.access.canEdit, canAdmin: session.user.role === "ADMIN" });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  if (session.user.role !== "ADMIN") return errorResponse("Només els administradors poden modificar espais", "FORBIDDEN", 403);
  const { id } = await params;

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const parsed = espaiPatchSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  const meta = { ipAddress: getClientIp(req), userAgent: getUserAgent(req) };
  try {
    const espai = await updateEspai(session.user, id, parsed.data, meta);
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "DRIVE_ESPAI_UPDATE",
      resource: "DriveEspai",
      resourceId: id,
      details: { camps: Object.keys(parsed.data) },
      outcome: "SUCCESS",
      severity: "INFO",
      ...meta,
    });
    return Response.json(serializeEspai(espai));
  } catch (err) {
    if (err instanceof EspaiError) return errorResponse(err.message, err.code, err.status);
    throw err;
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  if (session.user.role !== "ADMIN") return errorResponse("Només els administradors poden eliminar espais", "FORBIDDEN", 403);
  const { id } = await params;

  const e = await prisma.driveEspai.findUnique({ where: { id }, select: { id: true, arrelId: true } });
  if (!e) return errorResponse("Espai no trobat", "NOT_FOUND", 404);
  await prisma.driveEspai.delete({ where: { id } });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_ESPAI_DELETE",
    resource: "DriveEspai",
    resourceId: id,
    details: { arrelId: e.arrelId },
    outcome: "SUCCESS",
    severity: "WARN",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  return Response.json({ success: true });
}
