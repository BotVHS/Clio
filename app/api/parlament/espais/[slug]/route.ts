import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canParlament, requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament, campsCanviats, canvisConfig } from "@/lib/parlament-espai-audit";

type Params = { params: { slug: string } };

const ESPAI_SELECT = {
  id: true, slug: true, nom: true, legislatura: true, descripcio: true, grupPropi: true, actiu: true,
  createdAt: true, updatedAt: true,
} as const;

/**
 * GET /api/parlament/espais/[slug] — dades de l'espai, permisos efectius de
 * l'usuari i un resum per a la pàgina d'inici (recomptes del tauler i membres).
 */
export async function GET(_req: NextRequest, { params }: Params) {
  // Qualsevol que hi pugui entrar (requireParlamentApi exigeix com a mínim una funcionalitat)
  const perm = await requireParlamentApi(params.slug, [
    ["tauler", "VIEW"], ["membres", "VIEW"], ["configuracio", "VIEW"], ["rols", "EDIT"], ["auditoria", "VIEW"],
    ["plens", "VIEW"], ["comissions", "VIEW"], ["iniciatives", "VIEW"], ["tramitacio", "VIEW"], ["govern", "VIEW"], ["preparacio", "VIEW"], ["cerca", "VIEW"],
  ]);
  if (!perm.ok) return perm.response;
  const { access } = perm;
  const espaiId = access.espai.id;

  const veuTauler = canParlament(access, "tauler");
  const [espai, membres, tasquesObertes, sprintActiu] = await Promise.all([
    prisma.espaiParlamentari.findUniqueOrThrow({ where: { id: espaiId }, select: ESPAI_SELECT }),
    prisma.parlamentMembre.groupBy({ by: ["carrec"], where: { espaiId }, _count: { _all: true } }),
    veuTauler ? prisma.parlamentTasca.count({ where: { espaiId, arxivadaAt: null, completadaAt: null } }) : null,
    veuTauler ? prisma.parlamentSprint.findFirst({ where: { espaiId, estat: "ACTIU" }, select: { id: true, nom: true, dataFi: true } }) : null,
  ]);

  return NextResponse.json(
    {
      espai,
      permisos: access.permisos,
      rolNom: access.membre?.rolNom ?? null,
      carrec: access.membre?.carrec ?? null,
      clioAdmin: access.clioAdmin,
      resum: {
        membres: Object.fromEntries(membres.map((m) => [m.carrec, m._count._all])),
        tasquesObertes,
        sprintActiu,
      },
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

const patchSchema = z.object({
  nom: z.string().trim().min(1).max(120).optional(),
  legislatura: z.string().trim().max(40).optional().nullable(),
  descripcio: z.string().trim().max(500).optional().nullable(),
  grupPropi: z.string().trim().max(120).optional().nullable(),
  /** Només administradors de Clio */
  actiu: z.boolean().optional(),
});

/** PATCH /api/parlament/espais/[slug] — dades generals de l'espai (Configuració). */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "configuracio", "EDIT");
  if (!perm.ok) return perm.response;
  const { access } = perm;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const body = parsed.data;
  if (body.actiu !== undefined && !access.clioAdmin) {
    return errorResponse("Només un administrador de Clio pot activar o desactivar l'espai", "FORBIDDEN", 403);
  }

  const abans = access.espai;
  const updated = await prisma.espaiParlamentari.update({
    where: { id: abans.id },
    data: {
      ...(body.nom !== undefined && { nom: body.nom }),
      ...(body.legislatura !== undefined && { legislatura: body.legislatura || null }),
      ...(body.descripcio !== undefined && { descripcio: body.descripcio || null }),
      ...(body.grupPropi !== undefined && { grupPropi: body.grupPropi || null }),
      ...(body.actiu !== undefined && { actiu: body.actiu }),
    },
    select: ESPAI_SELECT,
  });

  await auditParlament(perm, req, {
    action: "PARLAMENT_CONFIG_UPDATE", resource: "EspaiParlamentari", resourceId: abans.id,
    details: {
      camps: campsCanviats(body),
      canvis: canvisConfig(abans as unknown as Record<string, unknown>, body, ["actiu", "legislatura"]),
    },
    severity: "WARN",
  });

  return NextResponse.json(updated);
}

/**
 * DELETE /api/parlament/espais/[slug] — elimina l'espai amb tot el seu
 * contingut. Només administradors de Clio; cal confirmar-ho amb { confirmSlug }.
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "configuracio", "EDIT");
  if (!perm.ok) return perm.response;
  const { access } = perm;
  if (!access.clioAdmin) return errorResponse("Només un administrador de Clio pot eliminar l'espai", "FORBIDDEN", 403);

  const body = (await req.json().catch(() => null)) as { confirmSlug?: unknown } | null;
  if (body?.confirmSlug !== access.espai.slug) {
    return errorResponse("Cal confirmar escrivint l'identificador de l'espai", "VALIDATION_ERROR", 400);
  }

  const counts = await prisma.espaiParlamentari.findUnique({
    where: { id: access.espai.id },
    select: { _count: { select: { membres: true, tasques: true } } },
  });
  // Els membres tenen onDelete: Restrict cap als rols: primer es treuen els membres
  await prisma.$transaction([
    prisma.parlamentMembre.deleteMany({ where: { espaiId: access.espai.id } }),
    prisma.espaiParlamentari.delete({ where: { id: access.espai.id } }),
  ]);

  await auditParlament(perm, req, {
    action: "ESPAI_PARLAMENTARI_DELETE", resource: "EspaiParlamentari", resourceId: access.espai.id,
    details: { nom: access.espai.nom, membres: counts?._count.membres ?? 0, tasques: counts?._count.tasques ?? 0 },
    severity: "CRITICAL",
  });

  return NextResponse.json({ ok: true });
}
