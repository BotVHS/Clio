import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";

/** Cerques desades de l'usuari. */
export async function GET() {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;
  const items = await prisma.institucionsCercaGuardada.findMany({ where: { userId: perm.session.user.id }, orderBy: { createdAt: "desc" }, take: 100 });
  return NextResponse.json({ items });
}

/** Body: { nom, q, filtres } — `filtres` és la query string (sense q) de la cerca. */
export async function POST(req: NextRequest) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;
  const body = await req.json().catch(() => ({}));
  const nom = typeof body.nom === "string" ? body.nom.trim().slice(0, 120) : "";
  const q = typeof body.q === "string" ? body.q.trim().slice(0, 300) : "";
  const filtres = typeof body.filtres === "string" ? body.filtres.slice(0, 2000) : "";
  if (!nom) return errorResponse("Cal un nom per a la cerca", "VALIDATION_ERROR", 400);
  const n = await prisma.institucionsCercaGuardada.count({ where: { userId: perm.session.user.id } });
  if (n >= 100) return errorResponse("Màxim 100 cerques desades", "VALIDATION_ERROR", 400);
  const item = await prisma.institucionsCercaGuardada.create({ data: { userId: perm.session.user.id, nom, q, filtres: { qs: filtres } as Prisma.InputJsonValue } });
  await audit({ userId: perm.session.user.id, userEmail: perm.session.user.email, action: "INSTITUCIONS_CERCA_GUARDADA", resource: "InstitucionsCercaGuardada", resourceId: item.id, details: { nom, q } });
  return NextResponse.json(item, { status: 201 });
}
