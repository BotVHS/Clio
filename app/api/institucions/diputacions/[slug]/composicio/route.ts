import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { diputacioCarrecCreateSchema } from "@/lib/validations";
import { ZodError } from "zod";

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;

  const { slug } = await params;
  const diputacio = await prisma.diputacio.findUnique({ where: { slug } });
  if (!diputacio) return errorResponse("Diputació no trobada", "NOT_FOUND", 404);

  const items = await prisma.diputacioCarrec.findMany({
    where: { diputacioId: diputacio.id },
    orderBy: [{ actiu: "desc" }, { nom: "asc" }],
  });
  return NextResponse.json({ items });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const perm = await checkPermission("institucions.diputacions.composicio", "EDIT");
  if (!perm.ok) return perm.response;

  const { slug } = await params;
  const diputacio = await prisma.diputacio.findUnique({ where: { slug } });
  if (!diputacio) return errorResponse("Diputació no trobada", "NOT_FOUND", 404);

  try {
    const body = diputacioCarrecCreateSchema.parse(await req.json());
    const carrec = await prisma.diputacioCarrec.create({
      data: {
        diputacioId: diputacio.id,
        nom: body.nom,
        grupPolitic: body.grupPolitic ?? null,
        carrec: body.carrec ?? null,
        areaDelegada: body.areaDelegada ?? null,
        dedicacio: body.dedicacio ?? null,
        contacte: body.contacte ?? undefined,
        actiu: body.actiu,
        mandatInici: body.mandatInici ? new Date(body.mandatInici) : null,
        mandatFi: body.mandatFi ? new Date(body.mandatFi) : null,
        autorId: perm.session.user.id,
      },
    });

    await audit({
      userId: perm.session.user.id,
      userEmail: perm.session.user.email,
      action: "DIPUTACIO_CARREC_CREATE",
      resource: "DiputacioCarrec",
      resourceId: carrec.id,
      details: { diputacio: slug, carrec: body.carrec },
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return NextResponse.json(carrec, { status: 201 });
  } catch (err) {
    if (err instanceof ZodError) return errorResponse(err.issues[0]?.message || "Dades invàlides", "VALIDATION_ERROR", 400);
    return errorResponse(err instanceof Error ? err.message : "Error creant el càrrec", "INTERNAL_ERROR", 500);
  }
}
