// GET  /api/drive/nodes/[id]/tasques → { tasques: TascaJson[], canEdit }
// POST /api/drive/nodes/[id]/tasques { assignatId, text, venciment?: ISO|null } → TascaJson
// Crear tasques requereix poder editar el node; l'assignat ha de ser un usuari
// actiu que pugui VEURE el node (getNodeAccess amb el seu rol).
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";
import { checkRateLimit } from "@/lib/rate-limit";
import { MAX_TASQUES_NODE, parseTascaText, parseVenciment } from "@/lib/drive-tasques-core";
import { TASCA_SELECT, notifyTascaAssignada, serializeTasca, userCanViewNode } from "@/lib/drive-tasques";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  const acc = await getNodeAccess(perm.session.user, id);
  if (!acc.node || !acc.canView) return errorResponse("No trobat", "NOT_FOUND", 404);

  const rows = await prisma.driveTasca.findMany({
    where: { nodeId: id },
    orderBy: [{ fetaAt: { sort: "asc", nulls: "first" } }, { venciment: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    select: TASCA_SELECT,
    take: 200,
  });
  const now = Date.now();
  return Response.json({ tasques: rows.map((r) => serializeTasca(r, now)), canEdit: acc.canEdit });
}

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive:tasques:create:${session.user.id}`, 60, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { id } = await params;
  const acc = await getNodeAccess(session.user, id);
  if (!acc.node || !acc.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!acc.canEdit) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const b = (body ?? {}) as { assignatId?: unknown; text?: unknown; venciment?: unknown };
  const text = parseTascaText(b.text);
  if (!text) return errorResponse("Cal un text (màxim 500 caràcters)", "VALIDATION_ERROR", 400);
  const venciment = parseVenciment(b.venciment);
  if (venciment === "invalid") return errorResponse("Data de venciment invàlida", "VALIDATION_ERROR", 400);
  const assignatId = typeof b.assignatId === "string" && b.assignatId.length <= 64 ? b.assignatId : null;
  if (!assignatId) return errorResponse("Cal indicar a qui s'assigna", "VALIDATION_ERROR", 400);
  if (!(await userCanViewNode(assignatId, id))) {
    return errorResponse("Aquesta persona no té accés a l'element", "VALIDATION_ERROR", 400);
  }

  const obertes = await prisma.driveTasca.count({ where: { nodeId: id, fetaAt: null } });
  if (obertes >= MAX_TASQUES_NODE) return errorResponse("Massa tasques obertes en aquest element", "CONFLICT", 409);

  const tasca = await prisma.driveTasca.create({
    data: { nodeId: id, assignatId, creatPerId: session.user.id, text, venciment: venciment ?? null },
    select: TASCA_SELECT,
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_TASCA_CREATE",
    resource: "DriveTasca",
    resourceId: tasca.id,
    details: { nodeId: id, assignatId, venciment: tasca.venciment?.toISOString() ?? null },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  notifyTascaAssignada({ id: tasca.id, nodeId: id, text, assignatId }, acc.node.nom, { id: session.user.id, name: session.user.name }).catch(() => null);

  return Response.json(serializeTasca(tasca), { status: 201 });
}
