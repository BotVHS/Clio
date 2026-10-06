import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { cancellaTasca } from "@/lib/diputacions/tasques";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("institucions.configuracio", "EDIT");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  const t = await prisma.institucionsTasca.findUnique({ where: { id } });
  if (!t) return errorResponse("Tasca no trobada", "NOT_FOUND", 404);
  return NextResponse.json(t);
}

/** DELETE — cancel·la la tasca (cooperativa: s'atura al següent pas). */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("institucions.configuracio", "EDIT");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  const t = await prisma.institucionsTasca.findUnique({ where: { id } });
  if (!t) return errorResponse("Tasca no trobada", "NOT_FOUND", 404);
  if (t.estat !== "EN_CURS") return errorResponse("La tasca ja ha acabat", "CONFLICT", 409);
  cancellaTasca(id);
  await prisma.institucionsTasca.update({ where: { id }, data: { missatge: "Cancel·lant…" } });
  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "INSTITUCIONS_TASCA_CANCELLADA",
    resource: "InstitucionsTasca",
    resourceId: id,
    details: { tipus: t.tipus },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
