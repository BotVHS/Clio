// POST   /api/terminis/[id]/documents  { nodeId } — vincular un fitxer del Drive
// DELETE /api/terminis/[id]/documents?nodeId=… — desvincular-lo
import { NextRequest, NextResponse } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { linkDocument, unlinkDocument } from "@/lib/terminis";
import { isValidId } from "@/lib/terminis-core";

type Ctx = { params: Promise<{ id: string }> };

const CODES = { 400: "VALIDATION_ERROR", 403: "FORBIDDEN", 404: "NOT_FOUND" } as const;

export async function POST(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("agenda", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;
  if (!isValidId(id)) return errorResponse("Termini no trobat", "NOT_FOUND", 404);

  const rl = checkRateLimit(`terminis-write:${session.user.id}`, 120, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar d'aquí a uns minuts.", "RATE_LIMITED", 429);

  let body: { nodeId?: unknown };
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  if (!isValidId(body?.nodeId)) return errorResponse("Fitxer invàlid", "BAD_REQUEST", 400);

  // linkDocument comprova getNodeAccess(canView) sobre el node
  const res = await linkDocument(session.user, id, body.nodeId);
  if (!res.ok) return errorResponse(res.error, CODES[res.status], res.status);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "TERMINI_DOCUMENT_LINK",
    resource: "TerminiParlamentari",
    resourceId: id,
    details: { nodeId: body.nodeId },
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
  const nodeId = req.nextUrl.searchParams.get("nodeId");
  if (!isValidId(id)) return errorResponse("Termini no trobat", "NOT_FOUND", 404);
  if (!isValidId(nodeId)) return errorResponse("Fitxer invàlid", "BAD_REQUEST", 400);

  const res = await unlinkDocument(session.user, id, nodeId);
  if (!res.ok) return errorResponse(res.error, CODES[res.status], res.status);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "TERMINI_DOCUMENT_UNLINK",
    resource: "TerminiParlamentari",
    resourceId: id,
    details: { nodeId },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  }).catch(() => null);

  return NextResponse.json(res.value);
}
