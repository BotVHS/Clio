import { NextRequest, NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { validatePassword } from "@/lib/password-policy";
import { canAssignRol, canMunicipi, requireMunicipiApi, rolPermisos } from "@/lib/municipi-access";
import { municipiLevelAtLeast } from "@/lib/municipi-permissions";
import { sincronitzaAccesVideosEnSegonPla } from "@/lib/municipi-plens-videos";

type Params = { params: { slug: string; id: string } };

const patchSchema = z
  .object({
    rolId: z.string().min(1).max(64).optional(),
    password: z.string().min(1).max(200).optional(),
  })
  .refine((b) => b.rolId !== undefined || b.password !== undefined, { message: "Res a actualitzar" });

async function loadMembre(espaiId: string, id: string) {
  return prisma.municipiMembre.findFirst({
    where: { id, espaiId },
    select: {
      id: true,
      userId: true,
      rol: { select: { id: true, nom: true, sistema: true, permisos: true } },
      user: { select: { id: true, name: true, email: true, municipiOnly: true, _count: { select: { municipiMembres: true } } } },
    },
  });
}

/**
 * PATCH /api/municipi/[slug]/membres/[id] — canvia el rol d'un membre i/o
 * (només comptes exclusius) en restableix la contrasenya.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "membres", "EDIT");
  if (!perm.ok) return perm.response;
  const { session, access } = perm;
  const espaiId = access.espai.id;
  const ipAddress = getClientIp(req);
  const userAgent = getUserAgent(req);

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const body = parsed.data;

  const membre = await loadMembre(espaiId, params.id);
  if (!membre) return errorResponse("Membre no trobat", "NOT_FOUND", 404);

  // Ningú (llevat dels admins de Clio) es modifica a si mateix: evita autoescalades i autobloquejos
  if (membre.userId === session.user.id && !access.clioAdmin) {
    return errorResponse("No pots modificar el teu propi accés", "FORBIDDEN", 403);
  }
  // Tampoc es pot tocar algú amb més permisos que qui fa el canvi
  if (!canAssignRol(access, membre.rol)) {
    return errorResponse("No pots modificar un usuari amb més permisos que els teus", "FORBIDDEN", 403);
  }

  if (body.rolId !== undefined && body.rolId !== membre.rol.id) {
    const rol = await prisma.municipiRol.findFirst({ where: { id: body.rolId, espaiId } });
    if (!rol) return errorResponse("Rol no trobat", "NOT_FOUND", 404);
    if (!canAssignRol(access, rol)) {
      await audit({
        userId: session.user.id, userEmail: session.user.email,
        action: "PRIVILEGE_ESCALATION_BLOCKED", resource: "MunicipiMembre", resourceId: membre.id,
        details: { espaiId, rolId: rol.id, reason: "Rol amb més permisos que els de qui l'assigna" },
        outcome: "FAILURE", severity: "WARN", ipAddress, userAgent,
      });
      return errorResponse("No pots assignar un rol amb més permisos que els teus", "FORBIDDEN", 403);
    }
    await prisma.municipiMembre.update({ where: { id: membre.id }, data: { rolId: rol.id } });
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "MUNICIPI_MEMBRE_UPDATE", resource: "MunicipiMembre", resourceId: membre.id,
      details: { espaiId, userId: membre.userId, from: membre.rol.nom, to: rol.nom },
      outcome: "SUCCESS", severity: "WARN", ipAddress, userAgent,
    });
  }

  if (body.password !== undefined) {
    // Només comptes exclusius; si el compte és a més d'un municipi, només un admin de Clio
    if (!membre.user.municipiOnly) {
      return errorResponse("La contrasenya d'un usuari de Clio no es gestiona des del municipi", "FORBIDDEN", 403);
    }
    // Restablir la contrasenya d'algú amb els mateixos permisos equival a poder
    // actuar en nom seu: només ho fan qui gestiona permisos o un admin de Clio
    if (!access.clioAdmin && !canMunicipi(access, "permisos", "EDIT")) {
      const objectiu = rolPermisos(membre.rol);
      const inferior = Object.keys(objectiu).some((k) => municipiLevelAtLeast(access.permisos[k], objectiu[k]) && !municipiLevelAtLeast(objectiu[k], access.permisos[k]));
      if (!inferior) {
        return errorResponse("Només pots restablir la contrasenya d'usuaris amb menys permisos que tu", "FORBIDDEN", 403);
      }
    }
    if (membre.user._count.municipiMembres > 1 && !access.clioAdmin) {
      return errorResponse("Aquest compte té accés a altres municipis: demana-ho a un administrador de Clio", "FORBIDDEN", 403);
    }
    const policy = validatePassword(body.password, { name: membre.user.name, email: membre.user.email });
    if (!policy.valid) {
      await audit({
        userId: session.user.id, userEmail: session.user.email,
        action: "PASSWORD_POLICY_REJECTED", resource: "User", resourceId: membre.userId,
        details: { espaiId, context: "municipi-usuari-reset", violations: policy.errors },
        outcome: "FAILURE", severity: "WARN", ipAddress, userAgent,
      });
      return errorResponse(`Contrasenya insegura: ${policy.errors.join(". ")}`, "VALIDATION_ERROR", 400);
    }
    // Es revoquen les sessions obertes del compte (com a /api/auth/reset-password):
    // passwordChangedAt sol no n'hi ha prou, perquè es compara amb l'iat del JWT i
    // el middleware el renova a cada petició, de manera que la sessió antiga revivia
    const ara = new Date();
    await prisma.$transaction([
      prisma.user.update({
        where: { id: membre.userId },
        data: { passwordHash: await hash(body.password, 12), passwordChangedAt: ara },
      }),
      prisma.userSession.updateMany({
        where: { userId: membre.userId, revokedAt: null },
        data: { revokedAt: ara, revokedReason: "PASSWORD_RESET" },
      }),
    ]);
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "MUNICIPI_USUARI_PASSWORD_RESET", resource: "User", resourceId: membre.userId,
      details: { espaiId },
      outcome: "SUCCESS", severity: "WARN", ipAddress, userAgent,
    });
  }

  // Accés de lectura als vídeos dels plens al Drive segons el nou rol
  sincronitzaAccesVideosEnSegonPla(perm.access.espai.id);
  return NextResponse.json({ ok: true });
}

/**
 * DELETE /api/municipi/[slug]/membres/[id] — treu l'accés al municipi. Si era un
 * compte exclusiu i ja no és a cap municipi, es desactiva.
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "membres", "EDIT");
  if (!perm.ok) return perm.response;
  const { session, access } = perm;
  const espaiId = access.espai.id;

  const membre = await loadMembre(espaiId, params.id);
  if (!membre) return errorResponse("Membre no trobat", "NOT_FOUND", 404);
  if (membre.userId === session.user.id && !access.clioAdmin) {
    return errorResponse("No et pots treure a tu mateix", "FORBIDDEN", 403);
  }
  if (!canAssignRol(access, membre.rol)) {
    return errorResponse("No pots treure un usuari amb més permisos que els teus", "FORBIDDEN", 403);
  }

  // Qui surt del municipi deixa de constar com a responsable de les seves
  // targetes i subtasques (si no, el seu nom hi continuaria visible)
  const [, assignacions] = await prisma.$transaction([
    prisma.municipiMembre.delete({ where: { id: membre.id } }),
    prisma.municipiTascaAssignat.deleteMany({ where: { userId: membre.userId, tasca: { espaiId } } }),
    prisma.municipiSubtasca.updateMany({ where: { assignatId: membre.userId, tasca: { espaiId } }, data: { assignatId: null } }),
  ]);

  let desactivat = false;
  if (membre.user.municipiOnly && membre.user._count.municipiMembres <= 1) {
    await prisma.user.update({ where: { id: membre.userId }, data: { active: false } });
    await prisma.userSession.updateMany({
      where: { userId: membre.userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: "MUNICIPI_ACCESS_REMOVED" },
    });
    desactivat = true;
  }

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "MUNICIPI_MEMBRE_REMOVE", resource: "MunicipiMembre", resourceId: membre.id,
    details: { espaiId, userId: membre.userId, rol: membre.rol.nom, compteDesactivat: desactivat, targetesDesassignades: assignacions.count },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  // Ja no és membre: perd l'accés als vídeos dels plens al Drive
  sincronitzaAccesVideosEnSegonPla(perm.access.espai.id);
  return NextResponse.json({ ok: true, desactivat });
}
