import { NextRequest, NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { validatePassword } from "@/lib/password-policy";
import { canAssignRol, canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";
import { esConflicteUnic } from "@/lib/municipi-db";
import { sincronitzaAccesVideosEnSegonPla } from "@/lib/municipi-plens-videos";

type Params = { params: { slug: string } };

const MEMBRE_SELECT = {
  id: true,
  createdAt: true,
  rol: { select: { id: true, nom: true, sistema: true } },
  user: { select: { id: true, name: true, email: true, active: true, municipiOnly: true } },
} as const;

/** GET /api/municipi/[slug]/membres — usuaris amb accés al municipi. */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "membres", "VIEW");
  if (!perm.ok) return perm.response;

  const membres = await prisma.municipiMembre.findMany({
    where: { espaiId: perm.access.espai.id },
    select: MEMBRE_SELECT,
    orderBy: { user: { name: "asc" } },
  });
  // Els correus (també els del personal de Clio) només per a qui gestiona usuaris
  const veuCorreus = perm.access.clioAdmin || canMunicipi(perm.access, "membres", "EDIT");
  return NextResponse.json(veuCorreus ? membres : membres.map((m) => ({ ...m, user: { ...m.user, email: null } })));
}

const nouSchema = z.object({
  mode: z.literal("nou"),
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
  rolId: z.string().min(1).max(64),
});

const existentSchema = z.object({
  mode: z.literal("existent"),
  email: z.string().trim().toLowerCase().email().max(200),
  rolId: z.string().min(1).max(64),
});

const bodySchema = z.discriminatedUnion("mode", [nouSchema, existentSchema]);

/**
 * POST /api/municipi/[slug]/membres
 *  - mode "nou": crea un compte exclusiu del municipi (sense accés a Clio).
 *  - mode "existent": afegeix un compte que ja existeix (usuari de Clio o
 *    d'un altre municipi). Només administradors de Clio: des del municipi no es
 *    pot sondejar quins emails tenen compte a Clio.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "membres", "EDIT");
  if (!perm.ok) return perm.response;
  const { session, access } = perm;
  const espaiId = access.espai.id;
  const ipAddress = getClientIp(req);
  const userAgent = getUserAgent(req);

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const body = parsed.data;

  const rol = await prisma.municipiRol.findFirst({ where: { id: body.rolId, espaiId } });
  if (!rol) return errorResponse("Rol no trobat", "NOT_FOUND", 404);
  if (!canAssignRol(access, rol)) {
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "PRIVILEGE_ESCALATION_BLOCKED", resource: "MunicipiMembre",
      details: { espaiId, rolId: rol.id, reason: "Rol amb més permisos que els de qui l'assigna" },
      outcome: "FAILURE", severity: "WARN", ipAddress, userAgent,
    });
    return errorResponse("No pots assignar un rol amb més permisos que els teus", "FORBIDDEN", 403);
  }

  let userId: string;

  if (body.mode === "nou") {
    const policy = validatePassword(body.password, { name: body.name, email: body.email });
    if (!policy.valid) {
      await audit({
        userId: session.user.id, userEmail: session.user.email,
        action: "PASSWORD_POLICY_REJECTED", resource: "User",
        details: { espaiId: access.espai.id, context: "municipi-usuari", violations: policy.errors },
        outcome: "FAILURE", severity: "WARN", ipAddress, userAgent,
      });
      return errorResponse(`Contrasenya insegura: ${policy.errors.join(". ")}`, "VALIDATION_ERROR", 400);
    }

    const existing = await prisma.user.findUnique({ where: { email: body.email }, select: { id: true } });
    if (existing) {
      return errorResponse(
        access.clioAdmin
          ? "Ja existeix un compte amb aquest email: afegeix-lo com a usuari existent"
          : "Ja existeix un compte amb aquest email. Demana a un administrador de Clio que l'afegeixi al municipi.",
        "CONFLICT",
        409
      );
    }

    const user = await prisma.user.create({
      data: {
        name: body.name,
        email: body.email,
        passwordHash: await hash(body.password, 12),
        role: "COLLABORADOR",
        municipiOnly: true,
      },
      select: { id: true },
    }).catch((e) => {
      if (esConflicteUnic(e)) return null;
      throw e;
    });
    if (!user) return errorResponse("Ja existeix un compte amb aquest email", "CONFLICT", 409);
    userId = user.id;

    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "MUNICIPI_USUARI_CREATE", resource: "User", resourceId: user.id,
      details: { espaiId, email: body.email },
      outcome: "SUCCESS", severity: "WARN", ipAddress, userAgent,
    });
  } else {
    if (!access.clioAdmin) {
      return errorResponse("Només un administrador de Clio pot afegir comptes existents", "FORBIDDEN", 403);
    }
    const user = await prisma.user.findUnique({
      where: { email: body.email },
      select: { id: true, active: true, municipiOnly: true, mcpOnly: true },
    });
    if (!user) return errorResponse("No hi ha cap compte amb aquest email", "NOT_FOUND", 404);
    if (user.mcpOnly) return errorResponse("Un compte \"només MCP\" no pot accedir a municipis", "VALIDATION_ERROR", 400);
    // Un compte exclusiu que s'havia desactivat en treure'l de tots els municipis es reactiva
    if (user.municipiOnly && !user.active) {
      await prisma.user.update({ where: { id: user.id }, data: { active: true } });
      await audit({
        userId: session.user.id, userEmail: session.user.email,
        action: "MUNICIPI_USUARI_REACTIVAT", resource: "User", resourceId: user.id,
        details: { espaiId }, outcome: "SUCCESS", severity: "WARN", ipAddress, userAgent,
      });
    }
    userId = user.id;
  }

  const already = await prisma.municipiMembre.findUnique({
    where: { espaiId_userId: { espaiId, userId } },
    select: { id: true },
  });
  if (already) return errorResponse("Aquest usuari ja és membre del municipi", "CONFLICT", 409);

  const membre = await prisma.municipiMembre.create({
    data: { espaiId, userId, rolId: rol.id },
    select: MEMBRE_SELECT,
  }).catch((e) => {
    if (esConflicteUnic(e)) return null;
    throw e;
  });
  if (!membre) return errorResponse("Aquest usuari ja és membre del municipi", "CONFLICT", 409);

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "MUNICIPI_MEMBRE_ADD", resource: "MunicipiMembre", resourceId: membre.id,
    details: { espaiId, userId, rol: rol.nom, mode: body.mode },
    outcome: "SUCCESS", severity: "WARN", ipAddress, userAgent,
  });

  // Accés de lectura als vídeos dels plens al Drive segons el rol
  sincronitzaAccesVideosEnSegonPla(perm.access.espai.id);
  return NextResponse.json(membre, { status: 201 });
}
