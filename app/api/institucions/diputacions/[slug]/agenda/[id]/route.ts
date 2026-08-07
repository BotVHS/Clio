import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { diputacioAgendaUpdateSchema } from "@/lib/validations";
import { ZodError } from "zod";

async function assertManual(id: string) {
  const entry = await prisma.diputacioAgendaEntry.findUnique({ where: { id } });
  if (!entry) return { error: errorResponse("Entrada no trobada", "NOT_FOUND", 404) };
  if (entry.font === "AUTO") return { error: errorResponse("Aquesta entrada es sincronitza automàticament, no es pot editar", "FORBIDDEN", 403) };
  return { entry };
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const perm = await checkPermission("institucions.diputacions.agenda", "EDIT");
  if (!perm.ok) return perm.response;

  const { slug, id } = await params;
  const { error } = await assertManual(id);
  if (error) return error;

  try {
    const body = diputacioAgendaUpdateSchema.parse(await req.json());
    const updated = await prisma.diputacioAgendaEntry.update({
      where: { id },
      data: {
        ...(body.persona !== undefined ? { persona: body.persona } : {}),
        ...(body.data !== undefined ? { data: new Date(body.data) } : {}),
        ...(body.horaInici !== undefined ? { horaInici: body.horaInici } : {}),
        ...(body.activitat !== undefined ? { activitat: body.activitat } : {}),
        ...(body.lloc !== undefined ? { lloc: body.lloc } : {}),
      },
    });

    await audit({
      userId: perm.session.user.id,
      userEmail: perm.session.user.email,
      action: "DIPUTACIO_AGENDA_UPDATE",
      resource: "DiputacioAgendaEntry",
      resourceId: id,
      details: { diputacio: slug },
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof ZodError) return errorResponse(err.issues[0]?.message || "Dades invàlides", "VALIDATION_ERROR", 400);
    return errorResponse(err instanceof Error ? err.message : "Error actualitzant l'entrada", "INTERNAL_ERROR", 500);
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const perm = await checkPermission("institucions.diputacions.agenda", "EDIT");
  if (!perm.ok) return perm.response;

  const { slug, id } = await params;
  const { entry, error } = await assertManual(id);
  if (error) return error;

  await prisma.diputacioAgendaEntry.delete({ where: { id } });

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "DIPUTACIO_AGENDA_DELETE",
    resource: "DiputacioAgendaEntry",
    resourceId: id,
    details: { diputacio: slug, activitat: entry?.activitat },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return NextResponse.json({ ok: true });
}
