import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { diputacioCarrecUpdateSchema } from "@/lib/validations";
import { ZodError } from "zod";

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;

  const { id } = await params;
  const carrec = await prisma.diputacioCarrec.findUnique({ where: { id } });
  if (!carrec) return errorResponse("Càrrec no trobat", "NOT_FOUND", 404);
  return NextResponse.json(carrec);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const perm = await checkPermission("institucions.diputacions.composicio", "EDIT");
  if (!perm.ok) return perm.response;

  const { slug, id } = await params;
  const existing = await prisma.diputacioCarrec.findUnique({ where: { id } });
  if (!existing) return errorResponse("Càrrec no trobat", "NOT_FOUND", 404);

  try {
    const body = diputacioCarrecUpdateSchema.parse(await req.json());
    const carrec = await prisma.diputacioCarrec.update({
      where: { id },
      data: {
        ...(body.nom !== undefined ? { nom: body.nom } : {}),
        ...(body.grupPolitic !== undefined ? { grupPolitic: body.grupPolitic } : {}),
        ...(body.carrec !== undefined ? { carrec: body.carrec } : {}),
        ...(body.areaDelegada !== undefined ? { areaDelegada: body.areaDelegada } : {}),
        ...(body.dedicacio !== undefined ? { dedicacio: body.dedicacio } : {}),
        ...(body.contacte !== undefined ? { contacte: body.contacte ?? undefined } : {}),
        ...(body.actiu !== undefined ? { actiu: body.actiu } : {}),
        ...(body.mandatInici !== undefined ? { mandatInici: body.mandatInici ? new Date(body.mandatInici) : null } : {}),
        ...(body.mandatFi !== undefined ? { mandatFi: body.mandatFi ? new Date(body.mandatFi) : null } : {}),
      },
    });

    await audit({
      userId: perm.session.user.id,
      userEmail: perm.session.user.email,
      action: "DIPUTACIO_CARREC_UPDATE",
      resource: "DiputacioCarrec",
      resourceId: id,
      details: { diputacio: slug },
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return NextResponse.json(carrec);
  } catch (err) {
    if (err instanceof ZodError) return errorResponse(err.issues[0]?.message || "Dades invàlides", "VALIDATION_ERROR", 400);
    return errorResponse(err instanceof Error ? err.message : "Error actualitzant el càrrec", "INTERNAL_ERROR", 500);
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const perm = await checkPermission("institucions.diputacions.composicio", "EDIT");
  if (!perm.ok) return perm.response;

  const { slug, id } = await params;
  const existing = await prisma.diputacioCarrec.findUnique({ where: { id } });
  if (!existing) return errorResponse("Càrrec no trobat", "NOT_FOUND", 404);

  await prisma.diputacioCarrec.delete({ where: { id } });

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "DIPUTACIO_CARREC_DELETE",
    resource: "DiputacioCarrec",
    resourceId: id,
    details: { diputacio: slug, nom: existing.nom },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return NextResponse.json({ ok: true });
}
