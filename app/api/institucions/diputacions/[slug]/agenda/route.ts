import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { diputacioAgendaCreateSchema } from "@/lib/validations";
import { ZodError } from "zod";

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;

  const { slug } = await params;
  const diputacio = await prisma.diputacio.findUnique({ where: { slug } });
  if (!diputacio) return errorResponse("Diputació no trobada", "NOT_FOUND", 404);

  const { searchParams } = new URL(req.url);
  const desDe = searchParams.get("desDe");

  const items = await prisma.diputacioAgendaEntry.findMany({
    where: {
      diputacioId: diputacio.id,
      ...(desDe ? { data: { gte: new Date(desDe) } } : {}),
    },
    orderBy: { data: "asc" },
    take: 100,
  });

  return NextResponse.json({ items, editableManualment: diputacio.slug !== "barcelona" });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const perm = await checkPermission("institucions.diputacions.agenda", "EDIT");
  if (!perm.ok) return perm.response;

  const { slug } = await params;
  const diputacio = await prisma.diputacio.findUnique({ where: { slug } });
  if (!diputacio) return errorResponse("Diputació no trobada", "NOT_FOUND", 404);
  if (diputacio.slug === "barcelona") {
    return errorResponse("L'agenda de Barcelona es sincronitza automàticament, no es pot editar manualment", "FORBIDDEN", 403);
  }

  try {
    const body = diputacioAgendaCreateSchema.parse(await req.json());
    const entry = await prisma.diputacioAgendaEntry.create({
      data: {
        diputacioId: diputacio.id,
        persona: body.persona,
        data: new Date(body.data),
        horaInici: body.horaInici ?? null,
        activitat: body.activitat,
        lloc: body.lloc ?? null,
        font: "MANUAL",
        autorId: perm.session.user.id,
      },
    });

    await audit({
      userId: perm.session.user.id,
      userEmail: perm.session.user.email,
      action: "DIPUTACIO_AGENDA_CREATE",
      resource: "DiputacioAgendaEntry",
      resourceId: entry.id,
      details: { diputacio: slug },
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return NextResponse.json(entry, { status: 201 });
  } catch (err) {
    if (err instanceof ZodError) return errorResponse(err.issues[0]?.message || "Dades invàlides", "VALIDATION_ERROR", 400);
    return errorResponse(err instanceof Error ? err.message : "Error creant l'entrada", "INTERNAL_ERROR", 500);
  }
}
