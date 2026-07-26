import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { intervencioUpdateSchema } from "@/lib/validations";
import { indexIntervencio, removeIntervencio } from "@/lib/meilisearch";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const perm = await checkPermission("intervencions", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  try {
    const intervencio = await prisma.intervencio.findUnique({
      where: { id: params.id },
      include: {
        comissio: true,
        autor: { select: { id: true, name: true } },
      },
    });

    if (!intervencio) {
      await audit({ userId: session.user.id, userEmail: session.user.email, action: "INTERVENCIO_VIEW", resource: "Intervencio", resourceId: params.id, outcome: "FAILURE", severity: "WARN", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
      return errorResponse("Intervenció no trobada", "NOT_FOUND", 404);
    }

    await audit({ userId: session.user.id, userEmail: session.user.email, action: "INTERVENCIO_VIEW", resource: "Intervencio", resourceId: params.id, details: { politic: intervencio.politic, data: intervencio.data, tipusIntervencio: intervencio.tipusIntervencio }, outcome: "SUCCESS", severity: "INFO", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return NextResponse.json(intervencio);
  } catch (error) {
    logger.error({ error }, "Error fetching intervencio");
    return errorResponse("Error obtenint intervenció", "FETCH_ERROR", 500);
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const perm = await checkPermission("intervencions", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  try {
    const existing = await prisma.intervencio.findUnique({
      where: { id: params.id },
      select: { autorId: true },
    });

    if (!existing) {
      await audit({ userId: session.user.id, userEmail: session.user.email, action: "INTERVENCIO_UPDATE", resource: "Intervencio", resourceId: params.id, outcome: "FAILURE", severity: "WARN", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
      return errorResponse("Intervenció no trobada", "NOT_FOUND", 404);
    }

    if (existing.autorId !== session.user.id && session.user.role !== "ADMIN") {
      await audit({ userId: session.user.id, userEmail: session.user.email, action: "INTERVENCIO_UPDATE", resource: "Intervencio", resourceId: params.id, outcome: "FAILURE", severity: "WARN", details: { reason: "FORBIDDEN" }, ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
      return errorResponse("No autoritzat", "FORBIDDEN", 403);
    }

    const body = await req.json();
    const parsed = intervencioUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return zodErrorResponse(parsed.error);
    }

    const { data: input } = parsed;
    const updateData: Record<string, unknown> = { ...input };
    if (input.data) updateData.data = new Date(input.data);
    if (input.linkVideo === "") updateData.linkVideo = null;

    const intervencio = await prisma.intervencio.update({
      where: { id: params.id },
      data: updateData,
      include: { comissio: true },
    });

    try {
      await indexIntervencio(intervencio);
    } catch (searchError) {
      logger.warn({ searchError }, "Failed to update Meilisearch index");
    }

    await audit({ userId: session.user.id, userEmail: session.user.email, action: "INTERVENCIO_UPDATE", resource: "Intervencio", resourceId: params.id, details: { fields: Object.keys(input) }, outcome: "SUCCESS", severity: "INFO", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return NextResponse.json(intervencio);
  } catch (error) {
    logger.error({ error }, "Error updating intervencio");
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "INTERVENCIO_UPDATE", resource: "Intervencio", resourceId: params.id, outcome: "ERROR", severity: "ERROR", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return errorResponse("Error actualitzant intervenció", "UPDATE_ERROR", 500);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const perm = await checkPermission("intervencions.eliminar", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  try {
    const existing = await prisma.intervencio.findUnique({
      where: { id: params.id },
      select: { autorId: true, politic: true },
    });

    if (!existing) {
      await audit({ userId: session.user.id, userEmail: session.user.email, action: "INTERVENCIO_DELETE", resource: "Intervencio", resourceId: params.id, outcome: "FAILURE", severity: "WARN", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
      return errorResponse("Intervenció no trobada", "NOT_FOUND", 404);
    }

    if (existing.autorId !== session.user.id && session.user.role !== "ADMIN") {
      await audit({ userId: session.user.id, userEmail: session.user.email, action: "INTERVENCIO_DELETE", resource: "Intervencio", resourceId: params.id, outcome: "FAILURE", severity: "WARN", details: { reason: "FORBIDDEN" }, ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
      return errorResponse("No autoritzat", "FORBIDDEN", 403);
    }

    await prisma.intervencio.delete({ where: { id: params.id } });

    try {
      await removeIntervencio(params.id);
    } catch (searchError) {
      logger.warn({ searchError }, "Failed to remove from Meilisearch");
    }

    await audit({ userId: session.user.id, userEmail: session.user.email, action: "INTERVENCIO_DELETE", resource: "Intervencio", resourceId: params.id, details: { politic: existing.politic }, outcome: "SUCCESS", severity: "WARN", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "Error deleting intervencio");
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "INTERVENCIO_DELETE", resource: "Intervencio", resourceId: params.id, outcome: "ERROR", severity: "ERROR", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return errorResponse("Error eliminant intervenció", "DELETE_ERROR", 500);
  }
}
