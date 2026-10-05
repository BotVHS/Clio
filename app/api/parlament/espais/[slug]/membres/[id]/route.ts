import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canAssignRol, requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { PARLAMENT_CARRECS } from "@/lib/parlament-espai-permissions";

type Params = { params: { slug: string; id: string } };

const patchSchema = z
  .object({
    rolId: z.string().min(1).max(64).optional(),
    carrec: z.enum(PARLAMENT_CARRECS).optional(),
  })
  .refine((b) => b.rolId !== undefined || b.carrec !== undefined, { message: "Res a actualitzar" });

async function loadMembre(espaiId: string, id: string) {
  return prisma.parlamentMembre.findFirst({
    where: { id, espaiId },
    select: {
      id: true,
      userId: true,
      carrec: true,
      rol: { select: { id: true, nom: true, sistema: true, permisos: true } },
    },
  });
}

/** PATCH /api/parlament/espais/[slug]/membres/[id] — canvia el rol i/o el càrrec d'un membre. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "membres", "EDIT");
  if (!perm.ok) return perm.response;
  const { session, access } = perm;
  const espaiId = access.espai.id;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const body = parsed.data;

  const membre = await loadMembre(espaiId, params.id);
  if (!membre) return errorResponse("Membre no trobat", "NOT_FOUND", 404);

  const canviRol = body.rolId !== undefined && body.rolId !== membre.rol.id;
  // Ningú (llevat dels admins de Clio) es canvia el rol a si mateix: evita autoescalades
  if (canviRol && membre.userId === session.user.id && !access.clioAdmin) {
    return errorResponse("No pots canviar el teu propi rol", "FORBIDDEN", 403);
  }
  // Tampoc es pot tocar algú amb més permisos que qui fa el canvi
  if (!canAssignRol(access, membre.rol)) {
    return errorResponse("No pots modificar un membre amb més permisos que els teus", "FORBIDDEN", 403);
  }

  let rolNou: { id: string; nom: string } | null = null;
  if (canviRol) {
    const rol = await prisma.parlamentRol.findFirst({ where: { id: body.rolId, espaiId } });
    if (!rol) return errorResponse("Rol no trobat", "NOT_FOUND", 404);
    if (!canAssignRol(access, rol)) {
      await auditParlament(perm, req, {
        action: "PRIVILEGE_ESCALATION_BLOCKED", resource: "ParlamentMembre", resourceId: membre.id,
        details: { rolId: rol.id, reason: "Rol amb més permisos que els de qui l'assigna" },
        outcome: "FAILURE", severity: "WARN",
      });
      return errorResponse("No pots assignar un rol amb més permisos que els teus", "FORBIDDEN", 403);
    }
    rolNou = rol;
  }

  await prisma.parlamentMembre.update({
    where: { id: membre.id },
    data: {
      ...(rolNou && { rolId: rolNou.id }),
      ...(body.carrec !== undefined && { carrec: body.carrec }),
    },
  });

  await auditParlament(perm, req, {
    action: "PARLAMENT_MEMBRE_UPDATE", resource: "ParlamentMembre", resourceId: membre.id,
    details: {
      userId: membre.userId,
      ...(rolNou && { from: membre.rol.nom, to: rolNou.nom }),
      ...(body.carrec !== undefined && body.carrec !== membre.carrec && { carrec: `${membre.carrec}→${body.carrec}` }),
    },
    severity: "WARN",
  });

  return NextResponse.json({ ok: true });
}

/** DELETE /api/parlament/espais/[slug]/membres/[id] — treu l'accés a l'espai. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "membres", "EDIT");
  if (!perm.ok) return perm.response;
  const { session, access } = perm;
  const espaiId = access.espai.id;

  const membre = await loadMembre(espaiId, params.id);
  if (!membre) return errorResponse("Membre no trobat", "NOT_FOUND", 404);
  if (membre.userId === session.user.id && !access.clioAdmin) {
    return errorResponse("No et pots treure a tu mateix", "FORBIDDEN", 403);
  }
  if (!canAssignRol(access, membre.rol)) {
    return errorResponse("No pots treure un membre amb més permisos que els teus", "FORBIDDEN", 403);
  }

  // Qui surt de l'espai deixa de constar com a responsable de les seves targetes i subtasques
  const [, assignacions] = await prisma.$transaction([
    prisma.parlamentMembre.delete({ where: { id: membre.id } }),
    prisma.parlamentTascaAssignat.deleteMany({ where: { userId: membre.userId, tasca: { espaiId } } }),
    prisma.parlamentSubtasca.updateMany({ where: { assignatId: membre.userId, tasca: { espaiId } }, data: { assignatId: null } }),
  ]);

  await auditParlament(perm, req, {
    action: "PARLAMENT_MEMBRE_REMOVE", resource: "ParlamentMembre", resourceId: membre.id,
    details: { userId: membre.userId, rol: membre.rol.nom, targetesDesassignades: assignacions.count },
    severity: "WARN",
  });

  return NextResponse.json({ ok: true });
}
