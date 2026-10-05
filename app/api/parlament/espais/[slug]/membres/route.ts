import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canAssignRol, canParlament, requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { esConflicteUnic } from "@/lib/parlament-espai-db";
import { PARLAMENT_CARRECS } from "@/lib/parlament-espai-permissions";

type Params = { params: { slug: string } };

const MEMBRE_SELECT = {
  id: true,
  createdAt: true,
  carrec: true,
  rol: { select: { id: true, nom: true, sistema: true } },
  user: { select: { id: true, name: true, email: true, active: true } },
} as const;

/** GET /api/parlament/espais/[slug]/membres — membres de l'espai. */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "membres", "VIEW");
  if (!perm.ok) return perm.response;

  const membres = await prisma.parlamentMembre.findMany({
    where: { espaiId: perm.access.espai.id },
    select: MEMBRE_SELECT,
    orderBy: { user: { name: "asc" } },
  });
  // Els correus, només per a qui gestiona membres
  const veuCorreus = perm.access.clioAdmin || canParlament(perm.access, "membres", "EDIT");
  return NextResponse.json(veuCorreus ? membres : membres.map((m) => ({ ...m, user: { ...m.user, email: null } })));
}

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  rolId: z.string().min(1).max(64),
  carrec: z.enum(PARLAMENT_CARRECS).default("ALTRE"),
});

/**
 * POST /api/parlament/espais/[slug]/membres — afegeix un usuari de Clio que ja
 * existeix (el Parlament no té comptes exclusius). Mai comptes exclusius de
 * municipi ni "només MCP".
 */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "membres", "EDIT");
  if (!perm.ok) return perm.response;
  const { access } = perm;
  const espaiId = access.espai.id;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const body = parsed.data;

  const rol = await prisma.parlamentRol.findFirst({ where: { id: body.rolId, espaiId } });
  if (!rol) return errorResponse("Rol no trobat", "NOT_FOUND", 404);
  if (!canAssignRol(access, rol)) {
    await auditParlament(perm, req, {
      action: "PRIVILEGE_ESCALATION_BLOCKED", resource: "ParlamentMembre",
      details: { rolId: rol.id, reason: "Rol amb més permisos que els de qui l'assigna" },
      outcome: "FAILURE", severity: "WARN",
    });
    return errorResponse("No pots assignar un rol amb més permisos que els teus", "FORBIDDEN", 403);
  }

  const user = await prisma.user.findUnique({
    where: { email: body.email },
    select: { id: true, active: true, municipiOnly: true, mcpOnly: true },
  });
  if (!user || !user.active) return errorResponse("No hi ha cap usuari actiu de Clio amb aquest email", "NOT_FOUND", 404);
  if (user.municipiOnly || user.mcpOnly) {
    return errorResponse("Aquest compte no és un usuari de Clio i no pot accedir al Parlament", "VALIDATION_ERROR", 400);
  }

  const membre = await prisma.parlamentMembre
    .create({ data: { espaiId, userId: user.id, rolId: rol.id, carrec: body.carrec }, select: MEMBRE_SELECT })
    .catch((e) => {
      if (esConflicteUnic(e)) return null;
      throw e;
    });
  if (!membre) return errorResponse("Aquest usuari ja és membre de l'espai", "CONFLICT", 409);

  await auditParlament(perm, req, {
    action: "PARLAMENT_MEMBRE_ADD", resource: "ParlamentMembre", resourceId: membre.id,
    details: { userId: user.id, rol: rol.nom, carrec: body.carrec },
    severity: "WARN",
  });

  return NextResponse.json(membre, { status: 201 });
}
