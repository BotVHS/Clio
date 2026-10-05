import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { requireParlamentApi, rolPermisos } from "@/lib/parlament-espai-access";
import { esConflicteUnic } from "@/lib/parlament-espai-db";
import { isValidParlamentPermisosInput, normalizeParlamentPermisos } from "@/lib/parlament-espai-permissions";

type Params = { params: { slug: string } };

/**
 * GET /api/parlament/espais/[slug]/rols — rols de l'espai amb els permisos efectius i
 * el nombre de membres. Cal veure els usuaris (per triar-ne el rol) o gestionar permisos.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, [["membres", "VIEW"], ["rols", "EDIT"]]);
  if (!perm.ok) return perm.response;
  return NextResponse.json(await listRols(perm.access.espai.id));
}

async function listRols(espaiId: string) {
  const rols = await prisma.parlamentRol.findMany({
    where: { espaiId },
    select: {
      id: true, nom: true, descripcio: true, sistema: true, permisos: true, createdAt: true,
      _count: { select: { membres: true } },
    },
    orderBy: [{ sistema: "desc" }, { createdAt: "asc" }, { nom: "asc" }],
  });
  return rols.map(({ _count, ...r }) => ({ ...r, permisos: rolPermisos(r), membres: _count.membres }));
}

const createSchema = z.object({
  nom: z.string().trim().min(1).max(60),
  descripcio: z.string().trim().max(300).optional().nullable(),
  permisos: z.record(z.string(), z.string()).optional(),
});

/** POST /api/parlament/espais/[slug]/rols — crea un rol nou. */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "rols", "EDIT");
  if (!perm.ok) return perm.response;
  const { session, access } = perm;
  const espaiId = access.espai.id;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  if (parsed.data.permisos && !isValidParlamentPermisosInput(parsed.data.permisos)) {
    return errorResponse("Permisos invàlids", "VALIDATION_ERROR", 400);
  }

  const exists = await prisma.parlamentRol.findUnique({
    where: { espaiId_nom: { espaiId, nom: parsed.data.nom } },
    select: { id: true },
  });
  if (exists) return errorResponse("Ja hi ha un rol amb aquest nom", "CONFLICT", 409);

  const permisos = normalizeParlamentPermisos(parsed.data.permisos ?? {});
  const rol = await prisma.parlamentRol.create({
    data: {
      espaiId,
      nom: parsed.data.nom,
      descripcio: parsed.data.descripcio || null,
      permisos: permisos as Prisma.InputJsonValue,
    },
  }).catch((e) => {
    if (esConflicteUnic(e)) return null;
    throw e;
  });
  if (!rol) return errorResponse("Ja hi ha un rol amb aquest nom", "CONFLICT", 409);

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "PARLAMENT_ROL_CREATE", resource: "ParlamentRol", resourceId: rol.id,
    details: { espaiId, nom: rol.nom, permisos },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return NextResponse.json({ ...rol, permisos, membres: 0 }, { status: 201 });
}
