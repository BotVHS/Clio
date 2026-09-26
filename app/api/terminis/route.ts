// GET  /api/terminis — llistat per interval/filtres (?from&to ISO, ?tipus=A,B, ?comissioId, ?nodeId, ?q)
// POST /api/terminis — crear un termini (agenda EDIT)
import { NextRequest, NextResponse } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { getNodeAccess } from "@/lib/drive-access";
import { createTermini, listTerminis } from "@/lib/terminis";
import { isTerminiTipus, isValidId, parseTerminiInput, type TerminiTipusKey } from "@/lib/terminis-core";

const MAX_RANGE_MS = 400 * 24 * 3600 * 1000;

function parseDate(v: string | null): Date | null | undefined {
  if (!v) return undefined;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

export async function GET(req: NextRequest) {
  const perm = await checkPermission("agenda", "VIEW");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const sp = req.nextUrl.searchParams;

  const from = parseDate(sp.get("from"));
  const to = parseDate(sp.get("to"));
  if (from === null || to === null) return errorResponse("Dates invàlides", "BAD_REQUEST", 400);
  if (from && to && (to <= from || to.getTime() - from.getTime() > MAX_RANGE_MS)) {
    return errorResponse("Interval de dates invàlid (màxim 400 dies)", "BAD_REQUEST", 400);
  }

  const tipusRaw = sp.get("tipus");
  const tipus = tipusRaw ? tipusRaw.split(",").filter(Boolean) : [];
  if (!tipus.every(isTerminiTipus)) return errorResponse("Tipus invàlid", "BAD_REQUEST", 400);

  const comissioId = sp.get("comissioId") || undefined;
  if (comissioId && !isValidId(comissioId)) return errorResponse("Comissió invàlida", "BAD_REQUEST", 400);

  const nodeId = sp.get("nodeId") || undefined;
  if (nodeId) {
    if (!isValidId(nodeId)) return errorResponse("Fitxer invàlid", "BAD_REQUEST", 400);
    const acc = await getNodeAccess(user, nodeId);
    if (!acc.canView) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  }

  const q = sp.get("q")?.trim().slice(0, 200) || undefined;

  // Sense interval ni node: per defecte, des de fa 30 dies fins d'aquí a un any
  const now = Date.now();
  const items = await listTerminis(user, {
    from: from ?? (nodeId ? undefined : new Date(now - 30 * 24 * 3600 * 1000)),
    to: to ?? (nodeId ? undefined : new Date(now + 365 * 24 * 3600 * 1000)),
    tipus: tipus as TerminiTipusKey[],
    comissioId,
    nodeId,
    q,
  });
  return NextResponse.json({ items });
}

export async function POST(req: NextRequest) {
  const perm = await checkPermission("agenda", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`terminis-write:${session.user.id}`, 120, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar d'aquí a uns minuts.", "RATE_LIMITED", 429);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const parsed = parseTerminiInput(body, false);
  if (!parsed.ok) return errorResponse(parsed.error, "VALIDATION_ERROR", 400);

  const res = await createTermini(session.user, parsed.value);
  if (!res.ok) return errorResponse(res.error, res.status === 400 ? "VALIDATION_ERROR" : "FORBIDDEN", res.status);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "TERMINI_CREATE",
    resource: "TerminiParlamentari",
    resourceId: res.value.id,
    details: { tipus: res.value.tipus, data: res.value.data },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  }).catch(() => null);

  return NextResponse.json(res.value, { status: 201 });
}
