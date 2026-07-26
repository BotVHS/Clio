import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { hasPermission } from "@/lib/permissions";

// ─── GET /api/alerts — alerts actives per a l'usuari actual ──────────────────
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { searchParams } = new URL(req.url);
  const all = searchParams.get("all") === "1"; // admin: retorna totes

  if (all) {
    if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.alertes", "VIEW"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);
    const alerts = await prisma.alert.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { dismissals: true } } },
    });
    return Response.json(alerts);
  }

  // PERF-003: Límit d'alertes per evitar càrrega excessiva (màxim 50 actives per usuari)
  const now = new Date();
  const alerts = await prisma.alert.findMany({
    where: {
      active: true,
      AND: [
        { OR: [{ showFrom: null }, { showFrom: { lte: now } }] },
        { OR: [{ showUntil: null }, { showUntil: { gte: now } }] },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  // Filtra per target
  const userId = session.user.id;
  const targeted = alerts.filter((a) => {
    if (a.target === "ALL") return true;
    if (a.target === "SPECIFIC") return a.targetUsers.includes(userId);
    return true;
  });

  // Per alertes ONCE, exclou les ja descartades
  const alertIds = targeted.map((a) => a.id);
  const dismissed = await prisma.alertDismissal.findMany({
    where: { userId, alertId: { in: alertIds } },
    select: { alertId: true },
  });
  const dismissedSet = new Set(dismissed.map((d) => d.alertId));

  const visible = targeted.filter((a) => {
    if (a.frequency === "ONCE" && dismissedSet.has(a.id)) return false;
    return true;
  });

  return Response.json(visible);
}

// ─── POST /api/alerts — crear nova alerta (admin) ─────────────────────────────
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.alertes", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  let body: {
    title: string;
    message: string;
    color?: string;
    type?: string;
    target?: string;
    targetUsers?: string[];
    frequency?: string;
    showFrom?: string | null;
    showUntil?: string | null;
    active?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  const { title, message, color, type, target, targetUsers, frequency, showFrom, showUntil, active } = body;
  if (!title?.trim() || !message?.trim()) {
    return errorResponse("Títol i missatge obligatoris", "VALIDATION_ERROR", 400);
  }

  const VALID_COLORS = ["YELLOW", "GREEN", "RED", "BLUE"];
  const VALID_TYPES = ["BANNER", "MODAL", "TOAST"];
  const VALID_TARGETS = ["ALL", "SPECIFIC"];
  const VALID_FREQS = ["ONCE", "ALWAYS", "SCHEDULED"];

  if (color && !VALID_COLORS.includes(color)) return errorResponse("Color invàlid", "VALIDATION_ERROR", 400);
  if (type && !VALID_TYPES.includes(type)) return errorResponse("Tipus invàlid", "VALIDATION_ERROR", 400);
  if (target && !VALID_TARGETS.includes(target)) return errorResponse("Target invàlid", "VALIDATION_ERROR", 400);
  if (frequency && !VALID_FREQS.includes(frequency)) return errorResponse("Freqüència invàlida", "VALIDATION_ERROR", 400);

  const alert = await prisma.alert.create({
    data: {
      title: title.trim(),
      message: message.trim(),
      color: (color as never) ?? "YELLOW",
      type: (type as never) ?? "BANNER",
      target: (target as never) ?? "ALL",
      targetUsers: targetUsers ?? [],
      frequency: (frequency as never) ?? "ONCE",
      showFrom: showFrom ? new Date(showFrom) : null,
      showUntil: showUntil ? new Date(showUntil) : null,
      active: active !== false,
      createdBy: session.user.email ?? "admin",
    },
  });

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "ALERT_CREATE", resource: "Alert", resourceId: alert.id,
    details: { title, type, color, target, frequency },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return Response.json(alert, { status: 201 });
}
