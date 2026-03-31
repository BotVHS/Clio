import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// Accés exclusiu per a l'administrador de sistema
const LOGS_OWNER_EMAIL = "xlbert@proton.me";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }
  if (session.user.email !== LOGS_OWNER_EMAIL) {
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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: Record<string, any> = {};

  if (action)    where.action   = action;
  if (resource)  where.resource = resource;
  if (outcome)   where.outcome  = outcome;
  if (severity)  where.severity = severity;
  if (userEmail) where.userEmail = { contains: userEmail, mode: "insensitive" };

  if (from || to) {
    where.timestamp = {};
    if (from) where.timestamp.gte = new Date(from);
    if (to)   where.timestamp.lte = new Date(to);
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

  try {
    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { timestamp: "desc" },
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
      details: { page, limit, filters: { action, resource, outcome, severity, userEmail, from, to, search } },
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
  } catch (error) {
    return errorResponse("Error obtenint logs", "FETCH_ERROR", 500);
  }
}
