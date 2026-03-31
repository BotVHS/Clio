import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

type Params = { params: { id: string } };

// ─── PATCH /api/alerts/[id] — actualitzar alerta ─────────────────────────────
export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const existing = await prisma.alert.findUnique({ where: { id: params.id } });
  if (!existing) return errorResponse("Alerta no trobada", "NOT_FOUND", 404);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const VALID_COLORS = ["YELLOW", "GREEN", "RED", "BLUE"];
  const VALID_TYPES = ["BANNER", "MODAL", "TOAST"];
  const VALID_TARGETS = ["ALL", "SPECIFIC"];
  const VALID_FREQS = ["ONCE", "ALWAYS", "SCHEDULED"];

  const data: Record<string, unknown> = {};
  if (typeof body.title === "string") data.title = body.title.trim();
  if (typeof body.message === "string") data.message = body.message.trim();
  if (typeof body.color === "string" && VALID_COLORS.includes(body.color)) data.color = body.color;
  if (typeof body.type === "string" && VALID_TYPES.includes(body.type)) data.type = body.type;
  if (typeof body.target === "string" && VALID_TARGETS.includes(body.target)) data.target = body.target;
  if (Array.isArray(body.targetUsers)) data.targetUsers = body.targetUsers;
  if (typeof body.frequency === "string" && VALID_FREQS.includes(body.frequency)) data.frequency = body.frequency;
  if (body.showFrom !== undefined) data.showFrom = body.showFrom ? new Date(body.showFrom as string) : null;
  if (body.showUntil !== undefined) data.showUntil = body.showUntil ? new Date(body.showUntil as string) : null;
  if (typeof body.active === "boolean") data.active = body.active;

  const updated = await prisma.alert.update({ where: { id: params.id }, data });

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "INTERVENCIO_UPDATE", resource: "Alert", resourceId: params.id,
    details: { changes: Object.keys(data) },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return Response.json(updated);
}

// ─── DELETE /api/alerts/[id] — eliminar alerta ───────────────────────────────
export async function DELETE(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const existing = await prisma.alert.findUnique({ where: { id: params.id } });
  if (!existing) return errorResponse("Alerta no trobada", "NOT_FOUND", 404);

  await prisma.alert.delete({ where: { id: params.id } });

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "INTERVENCIO_DELETE", resource: "Alert", resourceId: params.id,
    details: { title: existing.title },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return new Response(null, { status: 204 });
}

// ─── POST /api/alerts/[id]/dismiss — descartar alerta ────────────────────────
// (implementat a [id]/dismiss/route.ts)
