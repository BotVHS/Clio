// GET  /api/drive/nodes/[id]/lectures → { canCreate, grupsPermesos, lectures: [estat], meves: [...] }
// POST /api/drive/nodes/[id]/lectures { grupId?, userIds?, dataLimit? } → { id, destinataris, senseAcces }
// Lectura obligatòria: vegeu lib/drive-lectures.ts. Crear-la requereix gestionar
// el node (propietari/admin), o ser ADMIN_GRUP/SECRETARIA del grup destinatari
// (i llavors només es pot enviar a aquell grup).
import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";
import { checkRateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";
import { parseLecturaInput } from "@/lib/drive-lectures-core";
import { LecturaError, canCreateLectura, createLectura, getLecturesForNode } from "@/lib/drive-lectures";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  const acc = await getNodeAccess(perm.session.user, id);
  if (!acc.node || !acc.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  return Response.json(await getLecturesForNode(perm.session.user, id, acc));
}

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive:lectures:create:${session.user.id}`, 20, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { id } = await params;
  const acc = await getNodeAccess(session.user, id);
  if (!acc.node || !acc.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (acc.node.tipus !== "FITXER") return errorResponse("Només es pot demanar la lectura de fitxers", "VALIDATION_ERROR", 400);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const input = parseLecturaInput(body);
  if (typeof input === "string") return errorResponse(input, "VALIDATION_ERROR", 400);

  if (!(await canCreateLectura(session.user, acc, input.grupId))) return errorResponse("Sense permisos", "FORBIDDEN", 403);
  // Via rol de grup: només al propi grup, no a usuaris solts
  if (!acc.canManage && input.userIds.length) {
    return errorResponse("Només pots enviar-la al teu grup", "FORBIDDEN", 403);
  }

  try {
    const res = await createLectura(
      { id: session.user.id, role: session.user.role, name: session.user.name },
      { id, nom: acc.node.nom },
      input
    );
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "DRIVE_LECTURA_CREATE",
      resource: "LecturaObligatoria",
      resourceId: res.id,
      details: {
        nodeId: id,
        grupId: input.grupId,
        destinataris: res.destinataris,
        senseAcces: res.senseAcces.length,
        dataLimit: input.dataLimit?.toISOString() ?? null,
      },
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
    return Response.json(res, { status: 201 });
  } catch (err) {
    if (err instanceof LecturaError) return errorResponse(err.message, err.code, err.status);
    logger.error({ err: String(err) }, "[drive-lectures] Error creant la lectura");
    return errorResponse("Error creant la lectura obligatòria", "CREATE_ERROR", 500);
  }
}
