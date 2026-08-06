import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const perm = await checkPermission("premsa.termes", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const terme = await prisma.termeMonitoratge.findUnique({
    where: { id: params.id },
    select: { userId: true },
  });

  if (!terme) return NextResponse.json({ error: "No trobat" }, { status: 404 });
  if (terme.userId !== session.user.id && session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autoritzat" }, { status: 403 });
  }

  await prisma.termeMonitoratge.delete({ where: { id: params.id } });
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "PREMSA_TERME_DELETE", resource: "TermeMonitoratge", resourceId: params.id,
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const perm = await checkPermission("premsa.termes", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const terme = await prisma.termeMonitoratge.findUnique({
    where: { id: params.id },
    select: { userId: true, actiu: true },
  });

  if (!terme) return NextResponse.json({ error: "No trobat" }, { status: 404 });
  if (terme.userId !== session.user.id) {
    return NextResponse.json({ error: "No autoritzat" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "PREMSA_TERME_UPDATE", resource: "TermeMonitoratge", resourceId: params.id,
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  const updated = await prisma.termeMonitoratge.update({
    where: { id: params.id },
    data: { actiu: typeof body.actiu === "boolean" ? body.actiu : !terme.actiu },
  });

  return NextResponse.json(updated);
}
