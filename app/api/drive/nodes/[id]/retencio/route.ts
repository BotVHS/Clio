// GET /api/drive/nodes/[id]/retencio — estat de retenció legal / política del node
//   (qualsevol usuari amb accés al node veu si està retingut; els detalls, només admins)
// PUT /api/drive/nodes/[id]/retencio — { legalHold?, holdMotiu?, eliminarDespresDies? } (només admins)
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { parseRetencioBody } from "@/lib/drive-retencio-core";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const access = await getNodeAccess(session.user, id, { allowTrashed: true });
  if (!access.canView) return errorResponse("No trobat", "NOT_FOUND", 404);

  const chainIds = access.chain.map((r) => r.id);
  const politiques = await prisma.drivePoliticaRetencio.findMany({ where: { nodeId: { in: chainIds } } });
  const byNode = new Map(politiques.map((p) => [p.nodeId, p]));
  // Cadena: node primer → el primer amb retenció és el més proper
  const holdRow = access.chain.find((r) => byNode.get(r.id)?.legalHold);
  const diesRow = access.chain.find((r) => byNode.get(r.id)?.eliminarDespresDies != null);
  const own = byNode.get(id) ?? null;
  const isAdmin = session.user.role === "ADMIN";

  let holdPer: { id: string; name: string } | null = null;
  const hold = holdRow ? byNode.get(holdRow.id)! : null;
  if (isAdmin && hold?.holdPerId) {
    holdPer = await prisma.user.findUnique({ where: { id: hold.holdPerId }, select: { id: true, name: true } });
  }

  return Response.json({
    legalHold: !!holdRow,
    directe: !!own?.legalHold,
    heretatDe: holdRow && holdRow.id !== id ? { id: holdRow.id, nom: holdRow.nom } : null,
    canManage: isAdmin,
    ...(isAdmin
      ? {
          holdMotiu: hold?.holdMotiu ?? null,
          holdAt: hold?.holdAt?.toISOString() ?? null,
          holdPer,
          eliminarDespresDies: own?.eliminarDespresDies ?? null,
          eliminarDespresDiesEfectiu: diesRow ? byNode.get(diesRow.id)!.eliminarDespresDies : null,
          politicaHeretadaDe: diesRow && diesRow.id !== id ? { id: diesRow.id, nom: diesRow.nom } : null,
        }
      : {}),
  });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  if (session.user.role !== "ADMIN") return errorResponse("Només un administrador pot gestionar la retenció", "FORBIDDEN", 403);

  const rl = checkRateLimit(`drive-retencio:${session.user.id}`, 30, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions", "RATE_LIMITED", 429);

  const { id } = await params;
  const access = await getNodeAccess(session.user, id, { allowTrashed: true });
  if (!access.canView || !access.node) return errorResponse("No trobat", "NOT_FOUND", 404);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const parsed = parseRetencioBody(body);
  if (!parsed.ok) return errorResponse(parsed.error, "VALIDATION_ERROR", 400);
  const v = parsed.value;

  const before = await prisma.drivePoliticaRetencio.findUnique({ where: { nodeId: id } });
  const data: {
    legalHold?: boolean; holdMotiu?: string | null; holdPerId?: string | null; holdAt?: Date | null;
    eliminarDespresDies?: number | null;
  } = {};
  if (v.legalHold !== undefined && v.legalHold !== !!before?.legalHold) {
    data.legalHold = v.legalHold;
    data.holdPerId = v.legalHold ? session.user.id : null;
    data.holdAt = v.legalHold ? new Date() : null;
    if (!v.legalHold) data.holdMotiu = null;
  }
  if (v.holdMotiu !== undefined && (v.legalHold ?? before?.legalHold)) data.holdMotiu = v.holdMotiu;
  if (v.eliminarDespresDies !== undefined) data.eliminarDespresDies = v.eliminarDespresDies;

  const saved = await prisma.drivePoliticaRetencio.upsert({
    where: { nodeId: id },
    create: { nodeId: id, legalHold: false, ...data },
    update: data,
  });

  const meta = { ipAddress: getClientIp(req), userAgent: getUserAgent(req) };
  if (data.legalHold !== undefined) {
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: data.legalHold ? "DRIVE_LEGAL_HOLD_SET" : "DRIVE_LEGAL_HOLD_RELEASE",
      resource: "DriveNode", resourceId: id,
      details: { motiu: saved.holdMotiu, tipus: access.node.tipus },
      outcome: "SUCCESS", severity: "WARN", ...meta,
    });
  }
  if (v.eliminarDespresDies !== undefined && v.eliminarDespresDies !== (before?.eliminarDespresDies ?? null)) {
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "DRIVE_RETENTION_UPDATE",
      resource: "DriveNode", resourceId: id,
      details: { de: before?.eliminarDespresDies ?? null, a: v.eliminarDespresDies },
      outcome: "SUCCESS", severity: "WARN", ...meta,
    });
  }

  // Fila sense cap efecte: es neteja
  if (!saved.legalHold && saved.eliminarDespresDies == null) {
    await prisma.drivePoliticaRetencio.delete({ where: { nodeId: id } }).catch(() => null);
  }

  return Response.json({
    legalHold: saved.legalHold,
    holdMotiu: saved.holdMotiu,
    holdAt: saved.holdAt?.toISOString() ?? null,
    eliminarDespresDies: saved.eliminarDespresDies,
  });
}
