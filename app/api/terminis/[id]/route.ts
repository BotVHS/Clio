// GET/PATCH/DELETE /api/terminis/[id]
import { NextRequest, NextResponse } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { deleteTermini, getTermini, updateTermini } from "@/lib/terminis";
import { isValidId, parseTerminiInput } from "@/lib/terminis-core";

type Ctx = { params: Promise<{ id: string }> };

const CODES = { 400: "VALIDATION_ERROR", 403: "FORBIDDEN", 404: "NOT_FOUND" } as const;

export async function GET(_req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("agenda", "VIEW");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  if (!isValidId(id)) return errorResponse("Termini no trobat", "NOT_FOUND", 404);
  const t = await getTermini(perm.session.user, id);
  if (!t) return errorResponse("Termini no trobat", "NOT_FOUND", 404);
  return NextResponse.json(t);
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("agenda", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;
  if (!isValidId(id)) return errorResponse("Termini no trobat", "NOT_FOUND", 404);

  const rl = checkRateLimit(`terminis-write:${session.user.id}`, 120, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar d'aquí a uns minuts.", "RATE_LIMITED", 429);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const parsed = parseTerminiInput(body, true);
  if (!parsed.ok) return errorResponse(parsed.error, "VALIDATION_ERROR", 400);

  const res = await updateTermini(session.user, id, parsed.value);
  if (!res.ok) return errorResponse(res.error, CODES[res.status], res.status);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "TERMINI_UPDATE",
    resource: "TerminiParlamentari",
    resourceId: id,
    details: { camps: Object.keys(parsed.value) },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  }).catch(() => null);

  return NextResponse.json(res.value);
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("agenda", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;
  if (!isValidId(id)) return errorResponse("Termini no trobat", "NOT_FOUND", 404);

  const res = await deleteTermini(session.user, id);
  if (!res.ok) return errorResponse(res.error, CODES[res.status], res.status);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "TERMINI_DELETE",
    resource: "TerminiParlamentari",
    resourceId: id,
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  }).catch(() => null);

  return NextResponse.json({ ok: true });
}
