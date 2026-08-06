import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkPermission("municipi", "VIEW");
  if (!perm.ok) return perm.response;

  const decret = await prisma.municipiDecret.findUnique({
    where: { id: params.id },
    include: { autor: { select: { id: true, name: true } } },
  });

  if (!decret) return errorResponse("No trobat", "NOT_FOUND", 404);

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_DECRET_VIEW", resource: "MunicipiDecret", resourceId: params.id,
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return NextResponse.json(decret);
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkPermission("municipi.decrets.eliminar", "EDIT");
  if (!perm.ok) return perm.response;

  const decret = await prisma.municipiDecret.findUnique({ where: { id: params.id } });
  if (!decret) return errorResponse("No trobat", "NOT_FOUND", 404);

  await prisma.municipiDecret.delete({ where: { id: params.id } });
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_DECRET_DELETE", resource: "MunicipiDecret", resourceId: params.id,
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
