import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  const r = await prisma.institucionsCercaGuardada.deleteMany({ where: { id, userId: perm.session.user.id } });
  if (!r.count) return errorResponse("No trobada", "NOT_FOUND", 404);
  await audit({ userId: perm.session.user.id, userEmail: perm.session.user.email, action: "INSTITUCIONS_CERCA_GUARDADA", resource: "InstitucionsCercaGuardada", resourceId: id, details: { esborrada: true } });
  return NextResponse.json({ ok: true });
}
