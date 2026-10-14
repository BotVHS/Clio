import { NextRequest, NextResponse } from "next/server";
import { Prisma, TerritoriJovent, MilitantEstat, NivellActivitat, PotencialPolitic } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { invalidaAtles } from "@/lib/atles-dades";
import { ineDeMilitant } from "@/lib/atles-integracions";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";
import { filtraPotencial, veuPotencial } from "@/lib/jovent-potencial";

// GET /api/jovent/militants — list with filters, scoped by role
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const responsable = await prisma.joventResponsable.findUnique({
      where: { userId: session.user.id },
    });

    // Only ADMIN or registered jovent responsables can access
    if (!responsable && session.user.role !== "ADMIN") {
      return errorResponse("No autoritzat", "FORBIDDEN", 403);
    }

    const { searchParams } = new URL(req.url);
    const search       = searchParams.get("search") ?? "";
    const activitat    = searchParams.get("activitat") ?? "";
    const estat        = searchParams.get("estat") ?? "";
    // Potencial polític: només admins (els altres no el poden ni filtrar)
    const ambPotencial = veuPotencial(session.user.role);
    const potencial    = ambPotencial ? searchParams.get("potencial") ?? "" : "";
    const comarca      = searchParams.get("comarca") ?? "";
    const territori    = searchParams.get("territori") ?? "";
    const sortBy       = searchParams.get("sortBy") ?? "dataAlta";
    const page         = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
    const limit        = Math.min(100, parseInt(searchParams.get("limit") ?? "50", 10));

    const where: Prisma.MilitantJoveWhereInput = {};

    // Territorial scoping
    if (responsable?.rol === "CAP_TERRITORIAL" && responsable.territori) {
      where.territori = responsable.territori;
    }

    if (search) {
      where.OR = [
        { nom:      { contains: search, mode: "insensitive" } },
        { municipi: { contains: search, mode: "insensitive" } },
        { comarca:  { contains: search, mode: "insensitive" } },
      ];
    }
    if (activitat)  where.activitat = activitat as NivellActivitat;
    if (estat)      where.estat     = estat as MilitantEstat;
    if (potencial)  where.potencial = potencial as PotencialPolitic;
    if (comarca)    where.comarca   = { contains: comarca, mode: "insensitive" };
    if (territori)  where.territori = territori as TerritoriJovent;

    const orderBy =
      sortBy === "nom"     ? { nom: "asc" as const } :
      sortBy === "edat"    ? { dataNaix: "asc" as const } :
                             { dataAlta: "desc" as const };

    const [items, total] = await Promise.all([
      prisma.militantJove.findMany({
        where,
        orderBy,
        skip:  (page - 1) * limit,
        take:  limit,
        include: { _count: { select: { notes: true } } },
      }),
      prisma.militantJove.count({ where }),
    ]);

    return NextResponse.json({ items: items.map((m) => filtraPotencial(m, ambPotencial)), total, page, limit });
  } catch (error) {
    logger.error({ error }, "Error fetching militants joves");
    return errorResponse("Error obtenint militants", "FETCH_ERROR", 500);
  }
}

// POST /api/jovent/militants — create single militant
export async function POST(req: NextRequest) {
  const perm = await checkPermission("jovent", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  try {
    const responsable = await prisma.joventResponsable.findUnique({
      where: { userId: session.user.id },
    });
    if (!responsable && session.user.role !== "ADMIN") {
      return errorResponse("No autoritzat", "FORBIDDEN", 403);
    }

    const body = await req.json();
    const { nom, dataNaix, municipi, comarca, dataAlta, estat, activitat, potencial, etiquetes } = body;
    let territori: TerritoriJovent = body.territori;

    if (!nom || !dataNaix || !municipi || !comarca || !territori) {
      return errorResponse("Falten camps obligatoris", "VALIDATION_ERROR", 400);
    }

    // SEC: CAP_TERRITORIAL can only create militants in their own territory
    if (responsable?.rol === "CAP_TERRITORIAL" && responsable.territori) {
      territori = responsable.territori;
    }

    const militant = await prisma.militantJove.create({
      data: {
        nom, dataNaix: new Date(dataNaix),
        municipi, comarca, territori,
        // Atles: INE resolt del text (null si no és segur → conciliació a l'Atles)
        municipiIne: await ineDeMilitant(municipi, comarca).catch(() => null),
        dataAlta: dataAlta ? new Date(dataAlta) : new Date(),
        estat:    (estat    ?? "ACTIU") as MilitantEstat,
        activitat: (activitat ?? "ACTIU") as NivellActivitat,
        potencial: (veuPotencial(session.user.role) && potencial ? potencial : "NO_VALORAT") as PotencialPolitic,
        etiquetes: etiquetes ?? [],
        creatPer: session.user.id,
      },
    });

    // Historial entry
    await prisma.joventHistorial.create({
      data: {
        militantId: militant.id,
        accio:      "Alta al partit",
        autorNom:   session.user.name ?? "Sistema",
        autorId:    session.user.id,
      },
    });

    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "JOVENT_MILITANT_CREATE",
      resource: "MilitantJove",
      resourceId: militant.id,
      details: { territori: militant.territori, municipi: militant.municipi },
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    invalidaAtles(); // els militants joves compten a l'Atles (estat, alertes)
    return NextResponse.json(filtraPotencial(militant, veuPotencial(session.user.role)), { status: 201 });
  } catch (error) {
    logger.error({ error }, "Error creating militant jove");
    return errorResponse("Error creant militant", "CREATE_ERROR", 500);
  }
}
