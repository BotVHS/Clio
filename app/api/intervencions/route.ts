import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { intervencioCreateSchema } from "@/lib/validations";
import { indexIntervencio } from "@/lib/meilisearch";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { intervencioListSelect } from "@/lib/db-selects";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";

export async function GET(req: NextRequest) {
  const perm = await checkPermission("intervencions", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { searchParams } = new URL(req.url);
  const cursor = searchParams.get("cursor");
  // SEC-015: Validació explícita de parseInt per evitar NaN en construcció de queries
  const limitRaw = parseInt(searchParams.get("limit") || "20", 10);
  const limit = Math.min(isNaN(limitRaw) || limitRaw < 1 ? 20 : limitRaw, 100);
  const comissioId = searchParams.get("comissioId");
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  const yearRaw = searchParams.get("year");
  const monthRaw = searchParams.get("month");
  // SEC-021: Validació de rang de dates (1900-any_actual+1)
  const year = yearRaw ? parseInt(yearRaw, 10) : null;
  const month = monthRaw ? parseInt(monthRaw, 10) : null;
  if (year !== null && (isNaN(year) || year < 1900 || year > new Date().getFullYear() + 1)) {
    return errorResponse("Any fora de rang vàlid", "VALIDATION_ERROR", 400);
  }
  if (month !== null && (isNaN(month) || month < 1 || month > 12)) {
    return errorResponse("Mes fora de rang vàlid (1-12)", "VALIDATION_ERROR", 400);
  }

  try {
    const where: Record<string, unknown> = {};
    if (comissioId) where.comissioId = comissioId;

    if (year !== null && month !== null) {
      const start = new Date(Date.UTC(year, month - 1, 1));
      const end = new Date(Date.UTC(year, month, 1));
      where.data = { gte: start, lt: end };
    } else if (from || to) {
      const dateFilter: Record<string, Date> = {};
      if (from) dateFilter.gte = new Date(from);
      if (to) dateFilter.lte = new Date(to);
      where.data = dateFilter;
    }

    const intervencions = await prisma.intervencio.findMany({
      where,
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: { data: "desc" },
      select: {
        ...intervencioListSelect,
        comissio: true,
        autor: { select: { id: true, name: true } },
      },
    });

    const hasMore = intervencions.length > limit;
    const items = hasMore ? intervencions.slice(0, -1) : intervencions;
    const nextCursor = hasMore ? items[items.length - 1].id : null;

    return NextResponse.json({ items, nextCursor });
  } catch (error) {
    logger.error({ error }, "Error fetching intervencions");
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "INTERVENCIO_LIST", resource: "Intervencio", outcome: "ERROR", severity: "ERROR", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return errorResponse("Error obtenint intervencions", "FETCH_ERROR", 500);
  }
}

export async function POST(req: NextRequest) {
  const perm = await checkPermission("intervencions.crear", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  try {
    const body = await req.json();
    const parsed = intervencioCreateSchema.safeParse(body);

    if (!parsed.success) {
      return zodErrorResponse(parsed.error);
    }

    const { data: input } = parsed;

    const intervencio = await prisma.intervencio.create({
      data: {
        comissioId: input.comissioId,
        data: new Date(input.data),
        autorId: session.user.id,
        politic: input.politic,
        tipusSessio: input.tipusSessio || null,
        tipusIntervencio: input.tipusIntervencio,
        resum: input.resum || null,
        textComplet: input.textComplet || null,
        paginesPDF: input.paginesPDF || null,
        temesPrincipals: input.temesPrincipals,
        tags: input.tags,
        linkVideo: input.linkVideo || null,
        valoracio: input.valoracio || null,
        notesPrivades: input.notesPrivades || null,
      },
      include: { comissio: true },
    });

    try {
      await indexIntervencio(intervencio);
    } catch (searchError) {
      logger.warn({ searchError }, "Failed to index in Meilisearch");
    }

    await audit({ userId: session.user.id, userEmail: session.user.email, action: "INTERVENCIO_CREATE", resource: "Intervencio", resourceId: intervencio.id, details: { politic: intervencio.politic, data: intervencio.data, tipusIntervencio: intervencio.tipusIntervencio }, outcome: "SUCCESS", severity: "INFO", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return NextResponse.json(intervencio, { status: 201 });
  } catch (error) {
    logger.error({ error }, "Error creating intervencio");
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "INTERVENCIO_CREATE", resource: "Intervencio", outcome: "ERROR", severity: "ERROR", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return errorResponse("Error creant intervenció", "CREATE_ERROR", 500);
  }
}
