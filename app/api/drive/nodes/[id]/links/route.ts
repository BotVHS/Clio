// GET/POST /api/drive/nodes/[id]/links — vincles d'un fitxer amb registres de Clio
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { getNodeAccess } from "@/lib/drive-access";
import { allowedEnllacTipus, canAccessEnllacTipus, resolveEntitats } from "@/lib/drive-enllacos";
import { entitatKey, parseEnllacInput } from "@/lib/drive-enllacos-core";

/**
 * Veure i vincular requereixen canView sobre el node (lib/drive-access), com els
 * comentaris, i a més el permís VIEW del mòdul de l'entitat (lib/permissions).
 * Crear un vincle exigeix a més el permís de mòdul drive EDIT.
 * Els vincles a entitats d'un mòdul sense accés no es mostren.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  if (!(await getNodeAccess(session.user, id)).canView) {
    return errorResponse("No trobat", "NOT_FOUND", 404);
  }

  const allowed = await allowedEnllacTipus(session.user);
  const links = await prisma.driveEnllac.findMany({
    where: { nodeId: id, entitatTipus: { in: Array.from(allowed) } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, entitatTipus: true, entitatId: true, createdAt: true, suggerit: true,
      creatPer: { select: { id: true, name: true } },
    },
  });
  const entitats = await resolveEntitats(links.map((l) => ({ tipus: l.entitatTipus, id: l.entitatId })));

  return Response.json({
    links: links.map((l) => ({
      ...l,
      // null si l'entitat s'ha eliminat (el vincle queda orfe fins que algú el tregui)
      entitat: entitats.get(entitatKey(l.entitatTipus, l.entitatId)) ?? null,
    })),
    tipusPermesos: Array.from(allowed),
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive-link:${session.user.id}`, 60, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa vincles en poc temps. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { id } = await params;
  if (!(await getNodeAccess(session.user, id)).canView) {
    return errorResponse("No trobat", "NOT_FOUND", 404);
  }

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const input = parseEnllacInput(body);
  if (!input.ok) return errorResponse(input.error, "VALIDATION_ERROR", 400);
  const { entitatTipus, entitatId } = input;

  if (!(await canAccessEnllacTipus(session.user, entitatTipus))) {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "PERMISSION_DENIED",
      resource: "DriveEnllac",
      resourceId: id,
      details: { nodeId: id, entitatTipus },
      outcome: "FAILURE",
      severity: "WARN",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
    return errorResponse("No tens accés a aquest tipus de registre", "FORBIDDEN", 403);
  }

  const node = await prisma.driveNode.findUnique({ where: { id }, select: { tipus: true } });
  if (!node) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (node.tipus !== "FITXER") return errorResponse("Només es poden vincular fitxers", "VALIDATION_ERROR", 400);

  const entitats = await resolveEntitats([{ tipus: entitatTipus, id: entitatId }]);
  const entitat = entitats.get(entitatKey(entitatTipus, entitatId));
  if (!entitat) return errorResponse("El registre no existeix", "NOT_FOUND", 404);

  let link;
  try {
    link = await prisma.driveEnllac.create({
      data: { nodeId: id, entitatTipus, entitatId, creatPerId: session.user.id },
      select: {
        id: true, entitatTipus: true, entitatId: true, createdAt: true,
        creatPer: { select: { id: true, name: true } },
      },
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      // Si era un vincle suggerit automàticament, afegir-lo equival a acceptar-lo
      const accepted = await prisma.driveEnllac.updateMany({
        where: { nodeId: id, entitatTipus, entitatId, suggerit: true },
        data: { suggerit: false, creatPerId: session.user.id },
      });
      if (accepted.count) {
        link = await prisma.driveEnllac.findFirstOrThrow({
          where: { nodeId: id, entitatTipus, entitatId },
          select: { id: true, entitatTipus: true, entitatId: true, createdAt: true, creatPer: { select: { id: true, name: true } } },
        });
      } else return errorResponse("Aquest fitxer ja està vinculat a aquest registre", "CONFLICT", 409);
    } else {
      throw error;
    }
  }

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_LINK_CREATE",
    resource: "DriveEnllac",
    resourceId: link.id,
    details: { nodeId: id, entitatTipus, entitatId },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ ...link, entitat }, { status: 201 });
}
