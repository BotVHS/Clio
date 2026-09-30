import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { requireMunicipiApi, rolPermisos } from "@/lib/municipi-access";
import { esConflicteUnic } from "@/lib/municipi-db";
import { isValidMunicipiPermisosInput, normalizeMunicipiPermisos } from "@/lib/municipi-permissions";

type Params = { params: { slug: string } };

/**
 * GET /api/municipi/[slug]/rols — rols del municipi amb els permisos efectius i
 * el nombre de membres. Cal veure els usuaris (per triar-ne el rol) o gestionar permisos.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, [["membres", "VIEW"], ["permisos", "EDIT"]]);
  if (!perm.ok) return perm.response;
  return NextResponse.json(await listRols(perm.access.espai.id));
}

async function listRols(espaiId: string) {
  const rols = await prisma.municipiRol.findMany({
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

/** POST /api/municipi/[slug]/rols — crea un rol nou. */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "permisos", "EDIT");
  if (!perm.ok) return perm.response;
  const { session, access } = perm;
  const espaiId = access.espai.id;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  if (parsed.data.permisos && !isValidMunicipiPermisosInput(parsed.data.permisos)) {
    return errorResponse("Permisos invàlids", "VALIDATION_ERROR", 400);
  }

  const exists = await prisma.municipiRol.findUnique({
    where: { espaiId_nom: { espaiId, nom: parsed.data.nom } },
    select: { id: true },
  });
  if (exists) return errorResponse("Ja hi ha un rol amb aquest nom", "CONFLICT", 409);

  const permisos = normalizeMunicipiPermisos(parsed.data.permisos ?? {});
  const rol = await prisma.municipiRol.create({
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
    action: "MUNICIPI_ROL_CREATE", resource: "MunicipiRol", resourceId: rol.id,
    details: { espaiId, nom: rol.nom, permisos },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return NextResponse.json({ ...rol, permisos, membres: 0 }, { status: 201 });
}
