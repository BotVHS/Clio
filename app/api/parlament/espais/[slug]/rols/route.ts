import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { actorDe, potParlament, requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { esConflicteUnic } from "@/lib/parlament-espai-db";
import { PLANTILLA_PER_CLAU, PLANTILLES_ROL, type RolsListResponse } from "@/lib/parlament-permisos-contracte";
import { diffPermisosRol, esPermisosRolInputValid, normalitzaPermisosRol, permisosDeRol, permisosRolBuits, potAtorgarRol } from "@/lib/parlament-permisos-motor";
import { membresPerRol, rolADTO } from "@/lib/parlament-permisos-db";
import { colorSchema, respostaEscalada } from "@/lib/parlament-permisos-rutes";

type Params = { params: { slug: string } };

const ROL_SELECT = {
  id: true, nom: true, descripcio: true, sistema: true, prioritat: true, color: true, plantilla: true, permisos: true,
  createdAt: true, updatedAt: true,
} as const;

/**
 * GET /api/parlament/espais/[slug]/rols — rols de l'espai (permisos v2
 * normalitzats, accions, membres i què en pot fer l'usuari). Cal veure els rols
 * o els membres (per triar-ne el rol).
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["rols.veure", "membres.veure"]);
  if (!perm.ok) return perm.response;
  const { access } = perm;
  const actor = actorDe(access);
  const [rols, counts] = await Promise.all([
    prisma.parlamentRol.findMany({ where: { espaiId: access.espai.id }, select: ROL_SELECT, orderBy: [{ sistema: "desc" }, { prioritat: "desc" }, { nom: "asc" }] }),
    membresPerRol(access.espai.id),
  ]);
  const body: RolsListResponse = {
    rols: rols.map((r) => rolADTO(r, counts.get(r.id) ?? 0, actor)),
    potCrear: potParlament(access, "rols.crear"),
    plantilles: PLANTILLES_ROL,
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}

const createSchema = z.object({
  nom: z.string().trim().min(1).max(60),
  descripcio: z.string().trim().max(300).optional().nullable(),
  color: colorSchema,
  prioritat: z.number().int().min(0).max(99).optional(),
  permisos: z.unknown().optional(),
  plantilla: z.string().max(40).optional(),
  clonarDe: z.string().max(64).optional(),
});

/** POST /api/parlament/espais/[slug]/rols — crea un rol (des de zero, d'una plantilla o clonant-ne un). */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "rols.crear");
  if (!perm.ok) return perm.response;
  const { access } = perm;
  const espaiId = access.espai.id;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const body = parsed.data;
  if (body.permisos !== undefined && !esPermisosRolInputValid(body.permisos)) {
    return errorResponse("Permisos invàlids", "VALIDATION_ERROR", 400);
  }

  // Base: plantilla, rol a clonar o buit
  let base = permisosRolBuits();
  let baseDescripcio: string | null = null;
  let baseColor: string | null = null;
  let basePrioritat = 0;
  let plantilla: string | null = null;
  if (body.plantilla) {
    const p = PLANTILLA_PER_CLAU[body.plantilla];
    if (!p) return errorResponse("Plantilla desconeguda", "VALIDATION_ERROR", 400);
    base = normalitzaPermisosRol(p.permisos);
    baseDescripcio = p.descripcio;
    baseColor = p.color;
    basePrioritat = p.prioritat;
    plantilla = p.clau;
  }
  let clonatDe: { id: string; nom: string } | null = null;
  if (body.clonarDe) {
    const orig = await prisma.parlamentRol.findFirst({ where: { id: body.clonarDe, espaiId }, select: ROL_SELECT });
    if (!orig) return errorResponse("Rol a clonar no trobat", "NOT_FOUND", 404);
    base = permisosDeRol(orig);
    baseDescripcio = orig.descripcio;
    baseColor = orig.color;
    basePrioritat = Math.min(orig.prioritat, 99);
    plantilla = orig.plantilla;
    clonatDe = { id: orig.id, nom: orig.nom };
  }
  const input = body.permisos as { nivells?: Record<string, string>; accions?: Record<string, string> } | undefined;
  const permisos = normalitzaPermisosRol({
    v: 2,
    nivells: { ...base.nivells, ...(input?.nivells ?? {}) },
    accions: input?.accions !== undefined ? input.accions : base.accions,
  });

  if (!potAtorgarRol(actorDe(access), { sistema: false, permisos })) {
    return respostaEscalada(perm, req, "ParlamentRol", { reason: "Rol amb permisos que l'autor no té", nom: body.nom });
  }

  const rol = await prisma.parlamentRol
    .create({
      data: {
        espaiId,
        nom: body.nom,
        descripcio: body.descripcio !== undefined ? body.descripcio || null : baseDescripcio,
        color: body.color !== undefined ? body.color : baseColor,
        prioritat: body.prioritat ?? basePrioritat,
        plantilla,
        permisos: permisos as unknown as Prisma.InputJsonValue,
      },
      select: ROL_SELECT,
    })
    .catch((e) => {
      if (esConflicteUnic(e)) return null;
      throw e;
    });
  if (!rol) return errorResponse("Ja hi ha un rol amb aquest nom", "CONFLICT", 409);

  await auditParlament(perm, req, {
    action: "PARLAMENT_ROL_CREATE",
    resource: "ParlamentRol",
    resourceId: rol.id,
    details: {
      nom: rol.nom,
      ...(plantilla && { plantilla }),
      ...(clonatDe && { clonatDe: clonatDe.id }),
      prioritat: rol.prioritat,
      canvis: diffPermisosRol(permisosRolBuits(), permisos),
    },
    severity: "WARN",
  });

  return NextResponse.json({ rol: rolADTO(rol, 0, actorDe(access)) }, { status: 201 });
}
