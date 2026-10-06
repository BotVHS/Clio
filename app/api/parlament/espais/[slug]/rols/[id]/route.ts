import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { actorDe, requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { esConflicteUnic } from "@/lib/parlament-espai-db";
import {
  diffCamps,
  diffPermisosRol,
  esPermisosRolInputValid,
  normalitzaPermisosRol,
  permisosDeRol,
  potAtorgarRol,
  potEditarRol,
  potEsborrarRol,
} from "@/lib/parlament-permisos-motor";
import { membresPerRol, rolADTO } from "@/lib/parlament-permisos-db";
import { colorSchema, respostaEscalada } from "@/lib/parlament-permisos-rutes";

type Params = { params: { slug: string; id: string } };

const ROL_SELECT = {
  id: true, nom: true, descripcio: true, sistema: true, prioritat: true, color: true, plantilla: true, permisos: true,
  createdAt: true, updatedAt: true,
} as const;

/** GET /api/parlament/espais/[slug]/rols/[id] — un rol. */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["rols.veure", "membres.veure"]);
  if (!perm.ok) return perm.response;
  const rol = await prisma.parlamentRol.findFirst({ where: { id: params.id, espaiId: perm.access.espai.id }, select: ROL_SELECT });
  if (!rol) return errorResponse("Rol no trobat", "NOT_FOUND", 404);
  const counts = await membresPerRol(perm.access.espai.id);
  return NextResponse.json({ rol: rolADTO(rol, counts.get(rol.id) ?? 0, actorDe(perm.access)) });
}

const patchSchema = z.object({
  nom: z.string().trim().min(1).max(60).optional(),
  descripcio: z.string().trim().max(300).optional().nullable(),
  color: colorSchema,
  prioritat: z.number().int().min(0).max(99).optional(),
  permisos: z.unknown().optional(),
});

/** PATCH /api/parlament/espais/[slug]/rols/[id] — reanomena el rol o en canvia descripció, color, prioritat o permisos. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "rols.editar");
  if (!perm.ok) return perm.response;
  const { access } = perm;
  const espaiId = access.espai.id;
  const actor = actorDe(access);

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const body = parsed.data;
  if (body.permisos !== undefined && !esPermisosRolInputValid(body.permisos)) {
    return errorResponse("Permisos invàlids", "VALIDATION_ERROR", 400);
  }

  const rol = await prisma.parlamentRol.findFirst({ where: { id: params.id, espaiId }, select: ROL_SELECT });
  if (!rol) return errorResponse("Rol no trobat", "NOT_FOUND", 404);
  if (rol.sistema) return errorResponse("El rol Administrador està protegit i no es pot modificar", "FORBIDDEN", 403);
  if (!potEditarRol(actor, rol)) {
    return respostaEscalada(perm, req, "ParlamentRol", { resourceId: rol.id, reason: "Rol amb més permisos que els de qui l'edita" }, "No pots modificar un rol amb permisos que tu no tens");
  }

  const abans = permisosDeRol(rol);
  const input = body.permisos as { nivells?: Record<string, string>; accions?: Record<string, string> } | undefined;
  const despres = input
    ? normalitzaPermisosRol({ v: 2, nivells: { ...abans.nivells, ...(input.nivells ?? {}) }, accions: input.accions !== undefined ? input.accions : abans.accions })
    : abans;
  if (input && !potAtorgarRol(actor, { sistema: false, permisos: despres })) {
    return respostaEscalada(perm, req, "ParlamentRol", { resourceId: rol.id, reason: "Permisos que l'autor no té" });
  }

  const updated = await prisma.parlamentRol
    .update({
      where: { id: rol.id },
      data: {
        ...(body.nom !== undefined && { nom: body.nom }),
        ...(body.descripcio !== undefined && { descripcio: body.descripcio || null }),
        ...(body.color !== undefined && { color: body.color }),
        ...(body.prioritat !== undefined && { prioritat: body.prioritat }),
        ...(input && { permisos: despres as unknown as Prisma.InputJsonValue }),
      },
      select: ROL_SELECT,
    })
    .catch((e) => {
      if (esConflicteUnic(e)) return null;
      throw e;
    });
  if (!updated) return errorResponse("Ja hi ha un rol amb aquest nom", "CONFLICT", 409);

  await auditParlament(perm, req, {
    action: "PARLAMENT_ROL_UPDATE",
    resource: "ParlamentRol",
    resourceId: rol.id,
    details: {
      nom: updated.nom,
      camps: diffCamps(
        { nom: rol.nom, descripcio: rol.descripcio ? "(text)" : null, color: rol.color, prioritat: rol.prioritat },
        {
          nom: body.nom,
          descripcio: body.descripcio === undefined ? undefined : body.descripcio ? "(text)" : null,
          color: body.color,
          prioritat: body.prioritat,
        }
      ),
      ...(input && { canvis: diffPermisosRol(abans, despres) }),
    },
    severity: "WARN",
  });

  const counts = await membresPerRol(espaiId);
  return NextResponse.json({ rol: rolADTO(updated, counts.get(updated.id) ?? 0, actor) });
}

/**
 * DELETE /api/parlament/espais/[slug]/rols/[id]?reassignarA=rolId — elimina un
 * rol que no sigui de sistema. Si té membres, cal indicar a quin rol passen.
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "rols.esborrar");
  if (!perm.ok) return perm.response;
  const { access } = perm;
  const espaiId = access.espai.id;
  const actor = actorDe(access);

  const rol = await prisma.parlamentRol.findFirst({ where: { id: params.id, espaiId }, select: ROL_SELECT });
  if (!rol) return errorResponse("Rol no trobat", "NOT_FOUND", 404);
  if (rol.sistema) return errorResponse("El rol Administrador està protegit i no es pot eliminar", "FORBIDDEN", 403);
  if (!potEsborrarRol(actor, rol)) {
    return respostaEscalada(perm, req, "ParlamentRol", { resourceId: rol.id, reason: "Rol amb més permisos que els de qui l'esborra" }, "No pots eliminar un rol amb permisos que tu no tens");
  }

  const afectats = await prisma.parlamentMembre.findMany({
    where: { espaiId, OR: [{ rolId: rol.id }, { rols: { some: { rolId: rol.id } } }] },
    select: { id: true, rolId: true, rols: { select: { rolId: true, rol: { select: { prioritat: true } } } } },
  });
  // Rols que li quedarien a cada membre afectat
  const restants = afectats.map((m) => {
    const ids = new Map<string, number>();
    for (const r of m.rols) if (r.rolId !== rol.id) ids.set(r.rolId, r.rol.prioritat);
    if (m.rolId !== rol.id && !ids.has(m.rolId)) ids.set(m.rolId, 0);
    return { membre: m, ids };
  });
  const senseRol = restants.filter((r) => r.ids.size === 0).length;

  const reassignarA = req.nextUrl.searchParams.get("reassignarA");
  let desti: { id: string; nom: string; sistema: boolean; permisos: unknown; prioritat: number } | null = null;
  if (senseRol > 0) {
    if (!reassignarA) {
      return errorResponse(
        `Aquest rol és l'únic de ${senseRol} membre${senseRol === 1 ? "" : "s"}: indica a quin rol passen (reassignarA)`,
        "CONFLICT",
        409
      );
    }
    desti = await prisma.parlamentRol.findFirst({ where: { id: reassignarA, espaiId }, select: { id: true, nom: true, sistema: true, permisos: true, prioritat: true } });
    if (!desti || desti.id === rol.id) return errorResponse("Rol de destinació no vàlid", "VALIDATION_ERROR", 400);
    if (!potAtorgarRol(actor, desti)) {
      return respostaEscalada(perm, req, "ParlamentRol", { resourceId: rol.id, reason: "Rol de destinació amb permisos que l'autor no té" });
    }
  }

  await prisma.$transaction(async (tx) => {
    for (const { membre, ids } of restants) {
      if (ids.size === 0 && desti) {
        await tx.parlamentMembreRol.upsert({
          where: { membreId_rolId: { membreId: membre.id, rolId: desti.id } },
          create: { membreId: membre.id, rolId: desti.id },
          update: {},
        });
        ids.set(desti.id, desti.prioritat);
      }
      if (membre.rolId === rol.id) {
        const nouPrincipal = Array.from(ids.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
        if (nouPrincipal) await tx.parlamentMembre.update({ where: { id: membre.id }, data: { rolId: nouPrincipal } });
      }
    }
    await tx.parlamentMembreRol.deleteMany({ where: { rolId: rol.id } });
    await tx.parlamentRol.delete({ where: { id: rol.id } });
  });

  await auditParlament(perm, req, {
    action: "PARLAMENT_ROL_DELETE",
    resource: "ParlamentRol",
    resourceId: rol.id,
    details: { nom: rol.nom, membresAfectats: afectats.length, ...(desti && { reassignatA: desti.nom }), canvis: diffPermisosRol(rol.permisos, {}) },
    severity: "WARN",
  });
  return NextResponse.json({ ok: true });
}
