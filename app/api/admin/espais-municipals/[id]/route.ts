import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { requireClioAdminApi } from "@/lib/municipi-access";
import { esConflicteUnic } from "@/lib/municipi-db";
import { isValidMunicipiSlug } from "@/lib/municipi-permissions";
import { sincronitzaAccesVideosEnSegonPla } from "@/lib/municipi-plens-videos";

type Params = { params: { id: string } };

const patchSchema = z.object({
  nom: z.string().trim().min(1).max(120).optional(),
  slug: z.string().trim().toLowerCase().max(50).optional(),
  descripcio: z.string().trim().max(500).optional().nullable(),
  actiu: z.boolean().optional(),
});

/** PATCH /api/admin/espais-municipals/[id] — nom, identificador, descripció o activació. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireClioAdminApi();
  if (!perm.ok) return perm.response;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const body = parsed.data;

  const espai = await prisma.espaiMunicipal.findUnique({ where: { id: params.id } });
  if (!espai) return errorResponse("Municipi no trobat", "NOT_FOUND", 404);

  if (body.slug !== undefined && body.slug !== espai.slug) {
    if (!isValidMunicipiSlug(body.slug)) return errorResponse("Identificador invàlid", "VALIDATION_ERROR", 400);
    if (await prisma.espaiMunicipal.findUnique({ where: { slug: body.slug }, select: { id: true } })) {
      return errorResponse("Ja existeix un municipi amb aquest identificador", "CONFLICT", 409);
    }
  }

  const updated = await prisma.espaiMunicipal.update({
    where: { id: espai.id },
    data: {
      ...(body.nom !== undefined && { nom: body.nom }),
      ...(body.slug !== undefined && { slug: body.slug }),
      ...(body.descripcio !== undefined && { descripcio: body.descripcio || null }),
      ...(body.actiu !== undefined && { actiu: body.actiu }),
    },
  }).catch((e) => {
    if (esConflicteUnic(e)) return null;
    throw e;
  });
  if (!updated) return errorResponse("Ja existeix un municipi amb aquest identificador", "CONFLICT", 409);

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "ESPAI_MUNICIPAL_UPDATE", resource: "EspaiMunicipal", resourceId: espai.id,
    details: { canvis: body, slugAnterior: espai.slug },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  // Un espai desactivat no dona accés als vídeos dels plens al Drive
  sincronitzaAccesVideosEnSegonPla(updated.id);
  return NextResponse.json(updated);
}

/**
 * DELETE /api/admin/espais-municipals/[id] — elimina el municipi amb tots els
 * seus decrets, rols i membres. Cal confirmar-ho enviant { confirmSlug }.
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireClioAdminApi();
  if (!perm.ok) return perm.response;

  const body = (await req.json().catch(() => null)) as { confirmSlug?: unknown } | null;
  const espai = await prisma.espaiMunicipal.findUnique({
    where: { id: params.id },
    select: { id: true, slug: true, nom: true, _count: { select: { decrets: true, membres: true } } },
  });
  if (!espai) return errorResponse("Municipi no trobat", "NOT_FOUND", 404);
  if (body?.confirmSlug !== espai.slug) {
    return errorResponse("Cal confirmar escrivint l'identificador del municipi", "VALIDATION_ERROR", 400);
  }

  // Els membres s'eliminen en cascada; els rols tenen onDelete: Restrict des dels membres,
  // així que primer es treuen els membres i després la resta cau amb l'espai.
  // Comptes exclusius que només eren d'aquest espai: sense cap municipi on
  // entrar, es desactiven i se'n tanquen les sessions (com en treure'ls a mà).
  const orfes = await prisma.user.findMany({
    where: { municipiOnly: true, municipiMembres: { some: { espaiId: espai.id }, every: { espaiId: espai.id } } },
    select: { id: true },
  });
  const orfeIds = orfes.map((u) => u.id);
  const ara = new Date();

  await prisma.$transaction([
    prisma.municipiMembre.deleteMany({ where: { espaiId: espai.id } }),
    prisma.espaiMunicipal.delete({ where: { id: espai.id } }),
    prisma.user.updateMany({ where: { id: { in: orfeIds } }, data: { active: false } }),
    prisma.userSession.updateMany({
      where: { userId: { in: orfeIds }, revokedAt: null },
      data: { revokedAt: ara, revokedReason: "ESPAI_ELIMINAT" },
    }),
  ]);

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "ESPAI_MUNICIPAL_DELETE", resource: "EspaiMunicipal", resourceId: espai.id,
    details: { slug: espai.slug, nom: espai.nom, decrets: espai._count.decrets, membres: espai._count.membres, comptesDesactivats: orfeIds.length },
    outcome: "SUCCESS", severity: "CRITICAL",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  // Sense membres: es treuen les comparticions dels vídeos dels plens (que queden només per als admins)
  sincronitzaAccesVideosEnSegonPla(espai.id);
  return NextResponse.json({ ok: true });
}
