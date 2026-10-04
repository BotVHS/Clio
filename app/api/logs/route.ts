import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { auditRowsToCsv } from "@/lib/audit-labels";

/** Màxim de files per exportació CSV */
const MAX_CSV = 10_000;

/** Data d'un filtre; null si és buida o invàlida (abans una data mal formada feia petar la consulta). */
function dataValida(v: string | undefined): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }
  if (session.user.role !== "ADMIN") {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "AUDIT_LOGS_VIEW",
      resource: "AuditLog",
      outcome: "FAILURE",
      severity: "CRITICAL",
      details: { reason: "FORBIDDEN – accés no autoritzat als logs d'auditoria" },
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
    return errorResponse("Accés restringit", "FORBIDDEN", 403);
  }

  const { searchParams } = new URL(req.url);

  // ─── Valors per als desplegables (accions i recursos realment registrats, espais) ───
  if (searchParams.get("facets") === "1") {
    try {
      const [accions, recursos, espais] = await Promise.all([
        prisma.auditLog.groupBy({ by: ["action"], orderBy: { action: "asc" } }),
        prisma.auditLog.groupBy({ by: ["resource"], orderBy: { resource: "asc" } }),
        prisma.espaiMunicipal.findMany({ select: { id: true, slug: true, nom: true }, orderBy: { nom: "asc" } }),
      ]);
      return NextResponse.json({
        actions: accions.map((a) => a.action),
        resources: recursos.map((r) => r.resource),
        espais,
      });
    } catch {
      return errorResponse("Error obtenint els filtres", "FETCH_ERROR", 500);
    }
  }

  // ─── Filtres ───────────────────────────────────────────────────────────────
  const page    = Math.max(1, parseInt(searchParams.get("page")  || "1"));
  const limit   = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "50")));
  const skip    = (page - 1) * limit;

  const action    = searchParams.get("action")   || undefined;
  const resource  = searchParams.get("resource") || undefined;
  const outcome   = searchParams.get("outcome")  || undefined;
  const severity  = searchParams.get("severity") || undefined;
  const userEmail = searchParams.get("userEmail") || undefined;
  const from      = searchParams.get("from")     || undefined;
  const to        = searchParams.get("to")        || undefined;
  const search    = searchParams.get("search")   || undefined;
  const espaiId   = searchParams.get("espaiId")  || undefined;
  const format    = searchParams.get("format")   || undefined;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: Record<string, any> = {};

  if (action)    where.action   = action;
  if (resource)  where.resource = resource;
  if (outcome)   where.outcome  = outcome;
  if (severity)  where.severity = severity;
  if (userEmail) where.userEmail = { contains: userEmail, mode: "insensitive" };
  // "__cap" = events fora de qualsevol espai municipal
  if (espaiId)   where.espaiId = espaiId === "__cap" ? null : espaiId;

  const fromDate = dataValida(from);
  const toDate = dataValida(to);
  if (fromDate || toDate) {
    where.timestamp = {};
    if (fromDate) where.timestamp.gte = fromDate;
    if (toDate)   where.timestamp.lte = toDate;
  }

  if (search) {
    where.OR = [
      { action:    { contains: search, mode: "insensitive" } },
      { resource:  { contains: search, mode: "insensitive" } },
      { userEmail: { contains: search, mode: "insensitive" } },
      { ipAddress: { contains: search, mode: "insensitive" } },
      { resourceId:{ contains: search, mode: "insensitive" } },
    ];
  }

  // ─── Exportació CSV de tots els resultats filtrats (no només la pàgina) ───
  if (format === "csv") {
    try {
      const rows = await prisma.auditLog.findMany({
        where,
        orderBy: [{ timestamp: "desc" }, { id: "desc" }],
        take: MAX_CSV,
        select: {
          id: true, timestamp: true, userEmail: true, action: true, resource: true, resourceId: true,
          details: true, ipAddress: true, userAgent: true, outcome: true, severity: true, espaiId: true,
        },
      });
      await audit({
        userId: session.user.id,
        userEmail: session.user.email,
        action: "DATA_EXPORT",
        resource: "AuditLog",
        outcome: "SUCCESS",
        severity: "WARN",
        details: { format: "csv", files: rows.length, limit: MAX_CSV, filters: { action, resource, outcome, severity, userEmail, from, to, search, espai: espaiId } },
        ipAddress: getClientIp(req),
        userAgent: getUserAgent(req),
      });
      return new NextResponse(auditRowsToCsv(rows), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="audit_logs_${new Date().toISOString().slice(0, 10)}.csv"`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      return errorResponse("Error exportant els logs", "FETCH_ERROR", 500);
    }
  }

  try {
    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: [{ timestamp: "desc" }, { id: "desc" }],
        skip,
        take: limit,
        select: {
          id: true,
          timestamp: true,
          userEmail: true,
          sessionId: true,
          action: true,
          resource: true,
          resourceId: true,
          details: true,
          ipAddress: true,
          userAgent: true,
          outcome: true,
          severity: true,
          espaiId: true,
        },
      }),
    ]);

    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "AUDIT_LOGS_VIEW",
      resource: "AuditLog",
      outcome: "SUCCESS",
      severity: "INFO",
      details: { page, limit, filters: { action, resource, outcome, severity, userEmail, from, to, search, espai: espaiId } },
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return NextResponse.json({
      logs,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch {
    return errorResponse("Error obtenint logs", "FETCH_ERROR", 500);
  }
}
