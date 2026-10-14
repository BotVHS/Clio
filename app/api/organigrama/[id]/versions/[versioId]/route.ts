import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { potEditarPerTerritori } from "@/lib/organigrama/territori";
import { creaRedactor } from "@/lib/atles-organigrama-servei";

type Ctx = { params: { id: string; versioId: string } };

// ─── GET /api/organigrama/[id]/versions/[versioId] ─────────────────────────────
// Contingut d'una versió (per previsualitzar-la abans de restaurar).
export async function GET(_req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama", "VIEW");
  if (!perm.ok) return perm.response;

  const versio = await prisma.organigramaVersio.findFirst({
    where: { id: params.versioId, organigramaId: params.id },
    select: { id: true, nom: true, revisio: true, dades: true, createdAt: true },
  });
  if (!versio) return errorResponse("Versió no trobada", "NOT_FOUND", 404);
  return NextResponse.json({ ...versio, dades: await creaRedactor(perm.session.user.id, perm.session.user.role)(versio.dades) });
}

// ─── POST /api/organigrama/[id]/versions/[versioId] ────────────────────────────
// Restaura la versió: l'estat actual es desa abans com a versió automàtica
// perquè la restauració sempre es pugui desfer.
export async function POST(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;

  const [org, versio] = await Promise.all([
    prisma.organigrama.findUnique({ where: { id: params.id }, select: { dades: true, revisio: true, territori: true, restringitTerritori: true, atlesAbast: true } }),
    prisma.organigramaVersio.findFirst({
      where: { id: params.versioId, organigramaId: params.id },
      select: { dades: true, nom: true, createdAt: true },
    }),
  ]);
  if (!org || !versio) return errorResponse("Versió no trobada", "NOT_FOUND", 404);
  if (!(await potEditarPerTerritori(user.id, user.role, org))) {
    return errorResponse("Aquest organigrama només el poden editar els responsables del seu territori", "FORBIDDEN", 403);
  }

  const revisio = org.revisio + 1;
  await prisma.$transaction([
    prisma.organigramaVersio.create({
      data: {
        organigramaId: params.id, revisio: org.revisio,
        nom: `Abans de restaurar (${versio.nom ?? versio.createdAt.toISOString().slice(0, 16).replace("T", " ")})`,
        dades: org.dades as Prisma.InputJsonValue, creatPerId: user.id,
      },
    }),
    prisma.organigrama.update({
      where: { id: params.id },
      // Vinculat a l'Atles: el contingut restaurat pot ser antic → es marca com a desactualitzat
      data: { dades: versio.dades as Prisma.InputJsonValue, revisio, editatPerId: user.id, ...(org.atlesAbast ? { atlesHash: null } : {}) },
    }),
  ]);

  await audit({
    userId: user.id, userEmail: user.email,
    action: "ORGANIGRAMA_VERSION_RESTORE", resource: "Organigrama", resourceId: params.id,
    details: { versioId: params.versioId },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true, revisio });
}
