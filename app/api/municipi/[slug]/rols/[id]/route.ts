import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { campsCanviats, canvisConfig } from "@/lib/municipi-audit";
import { requireMunicipiApi, rolPermisos } from "@/lib/municipi-access";
import { esConflicteUnic } from "@/lib/municipi-db";
import { isValidMunicipiPermisosInput, normalizeMunicipiPermisos } from "@/lib/municipi-permissions";
import { sincronitzaAccesVideosEnSegonPla } from "@/lib/municipi-plens-videos";

type Params = { params: { slug: string; id: string } };

const patchSchema = z.object({
  nom: z.string().trim().min(1).max(60).optional(),
  descripcio: z.string().trim().max(300).optional().nullable(),
  permisos: z.record(z.string(), z.string()).optional(),
});

/** PATCH /api/municipi/[slug]/rols/[id] — reanomena el rol o en canvia els permisos. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "permisos", "EDIT");
  if (!perm.ok) return perm.response;
  const { session, access } = perm;
  const espaiId = access.espai.id;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const body = parsed.data;
  if (body.permisos && !isValidMunicipiPermisosInput(body.permisos)) {
    return errorResponse("Permisos invàlids", "VALIDATION_ERROR", 400);
  }

  const rol = await prisma.municipiRol.findFirst({ where: { id: params.id, espaiId } });
  if (!rol) return errorResponse("Rol no trobat", "NOT_FOUND", 404);
  if (rol.sistema) return errorResponse("El rol Administrador no es pot modificar", "FORBIDDEN", 403);

  if (body.nom && body.nom !== rol.nom) {
    const clash = await prisma.municipiRol.findUnique({
      where: { espaiId_nom: { espaiId, nom: body.nom } },
      select: { id: true },
    });
    if (clash) return errorResponse("Ja hi ha un rol amb aquest nom", "CONFLICT", 409);
  }

  const before = rolPermisos(rol);
  const permisos = body.permisos ? normalizeMunicipiPermisos(body.permisos) : before;
  const updated = await prisma.municipiRol.update({
    where: { id: rol.id },
    data: {
      ...(body.nom !== undefined && { nom: body.nom }),
      ...(body.descripcio !== undefined && { descripcio: body.descripcio || null }),
      ...(body.permisos && { permisos: permisos as Prisma.InputJsonValue }),
    },
    select: { id: true, nom: true, descripcio: true, sistema: true, createdAt: true, _count: { select: { membres: true } } },
  }).catch((e) => {
    if (esConflicteUnic(e)) return null;
    throw e;
  });
  if (!updated) return errorResponse("Ja hi ha un rol amb aquest nom", "CONFLICT", 409);

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "MUNICIPI_ROL_UPDATE", resource: "MunicipiRol", resourceId: rol.id,
    details: {
      espaiId, slug: access.espai.slug, nom: updated.nom, camps: campsCanviats(body), before, after: permisos,
      canvis: canvisConfig(before, permisos, Object.keys(permisos)),
    },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  const { _count, ...rest } = updated;
  // El permís «plens» del rol decideix l'accés als vídeos dels plens al Drive
  sincronitzaAccesVideosEnSegonPla(perm.access.espai.id);
  return NextResponse.json({ ...rest, permisos, membres: _count.membres });
}

/** DELETE /api/municipi/[slug]/rols/[id] — només rols sense membres i que no siguin de sistema. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "permisos", "EDIT");
  if (!perm.ok) return perm.response;
  const { session, access } = perm;
  const espaiId = access.espai.id;

  const rol = await prisma.municipiRol.findFirst({
    where: { id: params.id, espaiId },
    select: { id: true, nom: true, sistema: true, _count: { select: { membres: true } } },
  });
  if (!rol) return errorResponse("Rol no trobat", "NOT_FOUND", 404);
  if (rol.sistema) return errorResponse("El rol Administrador no es pot eliminar", "FORBIDDEN", 403);
  if (rol._count.membres > 0) {
    return errorResponse("Aquest rol encara té usuaris assignats: canvia'ls de rol primer", "CONFLICT", 409);
  }

  await prisma.municipiRol.delete({ where: { id: rol.id } });
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "MUNICIPI_ROL_DELETE", resource: "MunicipiRol", resourceId: rol.id,
    details: { espaiId, nom: rol.nom },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
