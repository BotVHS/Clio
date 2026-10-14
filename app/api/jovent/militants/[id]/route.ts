import { esAdminOMaster } from "@/lib/roles";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { invalidaAtles } from "@/lib/atles-dades";
import { ineDeMilitant } from "@/lib/atles-integracions";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";
import { filtraHistorialPotencial, filtraPotencial, veuPotencial } from "@/lib/jovent-potencial";

async function getResponsable(userId: string, role: string) {
  if (esAdminOMaster(role)) return { rol: "ASSESSOR_GENERAL", territori: null };
  return prisma.joventResponsable.findUnique({ where: { userId } });
}

function canAccessMilitant(responsable: { rol: string; territori: string | null } | null, militantTerritori: string) {
  if (!responsable) return false;
  if (responsable.rol === "ASSESSOR_GENERAL") return true;
  return responsable.territori === militantTerritori;
}

// GET /api/jovent/militants/[id]
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { id } = await params;

  try {
    const responsable = await getResponsable(session.user.id, session.user.role);
    if (!responsable) return errorResponse("No autoritzat", "FORBIDDEN", 403);

    const militant = await prisma.militantJove.findUnique({
      where: { id },
      include: {
        notes:    { orderBy: { createdAt: "desc" } },
        historial: { orderBy: { createdAt: "desc" }, take: 20 },
      },
    });

    if (!militant) return errorResponse("Militant no trobat", "NOT_FOUND", 404);
    if (!canAccessMilitant(responsable, militant.territori)) {
      return errorResponse("No autoritzat per a aquest territori", "FORBIDDEN", 403);
    }

    const ambPotencial = veuPotencial(session.user.role);
    return NextResponse.json(filtraPotencial({ ...militant, historial: filtraHistorialPotencial(militant.historial, ambPotencial) }, ambPotencial));
  } catch (error) {
    logger.error({ error }, "Error fetching militant jove");
    return errorResponse("Error obtenint militant", "FETCH_ERROR", 500);
  }
}

// PATCH /api/jovent/militants/[id]
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("jovent", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;

  try {
    const responsable = await getResponsable(session.user.id, session.user.role);
    if (!responsable) return errorResponse("No autoritzat", "FORBIDDEN", 403);

    const existing = await prisma.militantJove.findUnique({ where: { id } });
    if (!existing) return errorResponse("Militant no trobat", "NOT_FOUND", 404);
    if (!canAccessMilitant(responsable, existing.territori)) {
      return errorResponse("No autoritzat per a aquest territori", "FORBIDDEN", 403);
    }

    const body = await req.json();
    // El potencial polític només el poden canviar els admins
    const ambPotencial = veuPotencial(session.user.role);
    const allowedFields = (["estat", "activitat", "potencial", "etiquetes", "nom", "municipi", "comarca", "territori", "dataNaix", "dataAlta", "telefon", "emailContacte"] as const)
      .filter((f) => ambPotencial || f !== "potencial");
    const rawData: Record<string, unknown> = {};
    const historialEntries: Array<{ accio: string; camp: string; valorAntic: string; valorNou: string }> = [];

    const dateFields: ReadonlyArray<string> = ["dataNaix", "dataAlta"];
    for (const field of allowedFields) {
      if (field in body) {
        const existingVal = (existing as Record<string, unknown>)[field];
        const old = existingVal instanceof Date
          ? existingVal.toISOString()
          : String(existingVal ?? "");
        const rawNext = Array.isArray(body[field]) ? (body[field] as unknown[]).join(",") : body[field];
        const next = String(rawNext);
        if (old !== next) {
          rawData[field] = dateFields.includes(field) ? new Date(body[field] as string) : body[field];
          historialEntries.push({ accio: `Canvi ${field}`, camp: field, valorAntic: old, valorNou: next });
        }
      }
    }

    // Atles: si canvia el municipi o la comarca, es torna a resoldre l'INE
    if ("municipi" in rawData || "comarca" in rawData) {
      rawData.municipiIne = await ineDeMilitant(String(rawData.municipi ?? existing.municipi), String(rawData.comarca ?? existing.comarca)).catch(() => null);
    }
    const data = rawData as Prisma.MilitantJoveUpdateInput;
    const updated = await prisma.militantJove.update({ where: { id }, data });

    // Write historial
    if (historialEntries.length > 0) {
      await prisma.joventHistorial.createMany({
        data: historialEntries.map((h) => ({
          militantId: id,
          accio:      h.accio,
          camp:       h.camp,
          valorAntic: h.valorAntic,
          valorNou:   h.valorNou,
          autorId:    session.user.id,
          autorNom:   session.user.name ?? "Sistema",
        })),
      });
    }

    // Audit: emit BAIXA event if estat changed to BAIXA, otherwise generic UPDATE
    const isBaixa = data.estat === "BAIXA" && existing.estat !== "BAIXA";
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: isBaixa ? "JOVENT_MILITANT_BAIXA" : "JOVENT_MILITANT_UPDATE",
      resource: "MilitantJove",
      resourceId: id,
      details: { changedFields: historialEntries.map(h => h.camp) },
      outcome: "SUCCESS",
      severity: isBaixa ? "WARN" : "INFO",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    invalidaAtles();
    return NextResponse.json(filtraPotencial(updated, ambPotencial));
  } catch (error) {
    logger.error({ error }, "Error updating militant jove");
    return errorResponse("Error actualitzant militant", "UPDATE_ERROR", 500);
  }
}

// DELETE /api/jovent/militants/[id]
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("jovent", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;

  try {
    const responsable = await getResponsable(session.user.id, session.user.role);
    if (!responsable) return errorResponse("No autoritzat", "FORBIDDEN", 403);

    // Only ASSESSOR_GENERAL (and ADMIN mapped above) can delete militants
    if (responsable.rol !== "ASSESSOR_GENERAL") {
      return errorResponse("Només l'assessor general pot eliminar militants", "FORBIDDEN", 403);
    }

    const militant = await prisma.militantJove.findUnique({ where: { id } });
    if (!militant) return errorResponse("Militant no trobat", "NOT_FOUND", 404);

    await prisma.militantJove.delete({ where: { id } });
    invalidaAtles();

    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "JOVENT_MILITANT_DELETE",
      resource: "MilitantJove",
      resourceId: id,
      details: { nom: militant.nom, territori: militant.territori, municipi: militant.municipi },
      outcome: "SUCCESS",
      severity: "WARN",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    logger.error({ error }, "Error deleting militant jove");
    return errorResponse("Error eliminant militant", "DELETE_ERROR", 500);
  }
}
