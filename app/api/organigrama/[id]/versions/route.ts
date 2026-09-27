import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { versionCreateSchema } from "@/lib/organigrama/schema";
import { potEditarPerTerritori } from "@/lib/organigrama/territori";

type Ctx = { params: { id: string } };

// ─── GET /api/organigrama/[id]/versions ────────────────────────────────────────
export async function GET(_req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama", "VIEW");
  if (!perm.ok) return perm.response;

  const versions = await prisma.organigramaVersio.findMany({
    where: { organigramaId: params.id },
    select: { id: true, nom: true, revisio: true, createdAt: true, creatPer: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(versions);
}

// ─── POST /api/organigrama/[id]/versions ───────────────────────────────────────
// Desa una versió amb nom de l'estat actual (p.ex. "Abans del congrés").
export async function POST(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos de la petició invàlid", "VALIDATION_ERROR", 400);
  }
  const parsed = versionCreateSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  const org = await prisma.organigrama.findUnique({
    where: { id: params.id },
    select: { dades: true, revisio: true, territori: true, restringitTerritori: true },
  });
  if (!org) return errorResponse("Organigrama no trobat", "NOT_FOUND", 404);
  if (!(await potEditarPerTerritori(user.id, user.role, org))) {
    return errorResponse("Aquest organigrama només el poden editar els responsables del seu territori", "FORBIDDEN", 403);
  }

  const versio = await prisma.organigramaVersio.create({
    data: {
      organigramaId: params.id, nom: parsed.data.nom, revisio: org.revisio,
      dades: org.dades as Prisma.InputJsonValue, creatPerId: user.id,
    },
    select: { id: true, nom: true, revisio: true, createdAt: true },
  });

  await audit({
    userId: user.id, userEmail: user.email,
    action: "ORGANIGRAMA_VERSION_CREATE", resource: "Organigrama", resourceId: params.id,
    details: { versioId: versio.id, nom: versio.nom },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(versio, { status: 201 });
}
