import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { actorDe, potParlament, requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { PARLAMENT_CARRECS } from "@/lib/parlament-espai-permissions";
import { diffCamps, normalitzaAmbit, potAtorgarRol, potGestionarMembre } from "@/lib/parlament-permisos-motor";
import { accionsDeMembre, ambitPerDesar, assignacionsADTO, membreADTO, rolPrincipal } from "@/lib/parlament-permisos-db";
import {
  ambitSchema,
  assignacioSchema,
  carregaMembreAmbUsuari,
  dataSchema,
  dataFinsSchema,
  resumAssignacions,
  respostaEscalada,
  vigenciaValida,
} from "@/lib/parlament-permisos-rutes";

type Params = { params: { slug: string; id: string } };

/** GET /api/parlament/espais/[slug]/membres/[id] — un membre. */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "membres.veure");
  if (!perm.ok) return perm.response;
  const { access } = perm;
  const m = await carregaMembreAmbUsuari(access.espai.id, params.id);
  if (!m) return errorResponse("Membre no trobat", "NOT_FOUND", 404);
  return NextResponse.json({
    membre: membreADTO(m, { espaiActiu: access.espai.actiu, veuContacte: potParlament(access, "membres.veure_contacte"), actor: actorDe(access) }),
  });
}

const patchSchema = z
  .object({
    rols: z.array(assignacioSchema).min(1).max(20).optional(),
    rolId: z.string().min(1).max(64).optional(),
    carrec: z.enum(PARLAMENT_CARRECS).optional(),
    ambit: ambitSchema,
    validDesde: dataSchema,
    validFins: dataFinsSchema,
    suspes: z.boolean().optional(),
    suspesMotiu: z.string().trim().max(300).nullable().optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: "Res a actualitzar" });

/**
 * PATCH /api/parlament/espais/[slug]/membres/[id] — rols (amb àmbit i
 * vigència), càrrec, àmbit i vigència del membre (membres.editar) i suspensió
 * (membres.suspendre).
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  const body = parsed.success ? parsed.data : null;
  const editaDades = !!body && [body.rols, body.rolId, body.carrec, body.ambit, body.validDesde, body.validFins].some((v) => v !== undefined);
  const suspen = body?.suspes !== undefined || body?.suspesMotiu !== undefined;

  const perm = await requireParlamentApi(params.slug, editaDades || !suspen ? "membres.editar" : "membres.suspendre");
  if (!perm.ok) return perm.response;
  if (!body) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const { session, access } = perm;
  const espaiId = access.espai.id;
  const actor = actorDe(access);
  if (suspen && !potParlament(access, "membres.suspendre")) return errorResponse("No tens permís per suspendre membres", "FORBIDDEN", 403);

  const membre = await carregaMembreAmbUsuari(espaiId, params.id);
  if (!membre) return errorResponse("Membre no trobat", "NOT_FOUND", 404);

  const totPoderos = access.clioAdmin || access.master;
  const canviaRols = body.rols !== undefined || (body.rolId !== undefined && body.rolId !== membre.rolId);
  // Ningú (llevat dels admins de Clio) es canvia els propis rols, àmbit, vigència ni es suspèn
  if (membre.userId === session.user.id && !totPoderos && (canviaRols || body.ambit !== undefined || body.validDesde !== undefined || body.validFins !== undefined || suspen)) {
    return errorResponse("No pots canviar els teus propis permisos ni suspendre't", "FORBIDDEN", 403);
  }
  // Tampoc es pot tocar algú amb més permisos que qui fa el canvi
  if (!potGestionarMembre(actor, accionsDeMembre(membre, access.espai.actiu))) {
    return respostaEscalada(perm, req, "ParlamentMembre", { resourceId: membre.id, reason: "Membre amb més permisos que els de qui el modifica" }, "No pots modificar un membre amb permisos que tu no tens");
  }

  const validDesde = body.validDesde !== undefined ? body.validDesde : membre.validDesde;
  const validFins = body.validFins !== undefined ? body.validFins : membre.validFins;
  if (!vigenciaValida(validDesde, validFins)) return errorResponse("La data d'inici és posterior a la de fi", "VALIDATION_ERROR", 400);
  const ambitMembre = body.ambit !== undefined ? body.ambit : normalitzaAmbit(membre.ambit);

  // Noves assignacions
  let noves: Array<{ rolId: string; rolNom: string; prioritat: number; ambit: ReturnType<typeof normalitzaAmbit>; validDesde: Date | null; validFins: Date | null }> | null = null;
  if (canviaRols) {
    const llista = body.rols ?? [{ rolId: body.rolId!, ambit: undefined, validDesde: undefined, validFins: undefined }];
    if (new Set(llista.map((a) => a.rolId)).size !== llista.length) return errorResponse("Rol repetit", "VALIDATION_ERROR", 400);
    if (llista.some((a) => !vigenciaValida(a.validDesde, a.validFins))) return errorResponse("Vigència d'un rol invàlida", "VALIDATION_ERROR", 400);
    const rols = await prisma.parlamentRol.findMany({
      where: { espaiId, id: { in: llista.map((a) => a.rolId) } },
      select: { id: true, nom: true, sistema: true, permisos: true, prioritat: true },
    });
    if (rols.length !== llista.length) return errorResponse("Rol no trobat", "NOT_FOUND", 404);
    const perId = new Map(rols.map((r) => [r.id, r]));
    for (const a of llista) {
      const r = perId.get(a.rolId)!;
      if (!potAtorgarRol(actor, r, a.ambit ?? ambitMembre ?? null)) {
        return respostaEscalada(perm, req, "ParlamentMembre", { resourceId: membre.id, rolId: r.id, reason: "Rol amb més permisos que els de qui l'assigna" }, "No pots assignar un rol amb permisos que tu no tens");
      }
    }
    noves = llista.map((a) => {
      const r = perId.get(a.rolId)!;
      return { rolId: r.id, rolNom: r.nom, prioritat: r.prioritat, ambit: a.ambit ?? null, validDesde: a.validDesde ?? null, validFins: a.validFins ?? null };
    });
  }

  const abansRols = assignacionsADTO(membre);
  await prisma.$transaction(async (tx) => {
    if (noves) {
      await tx.parlamentMembreRol.deleteMany({ where: { membreId: membre.id } });
      await tx.parlamentMembreRol.createMany({
        data: noves.map((a) => ({
          membreId: membre.id, rolId: a.rolId, ambit: ambitPerDesar(a.ambit), validDesde: a.validDesde, validFins: a.validFins, creatPerId: session.user.id,
        })),
      });
    }
    await tx.parlamentMembre.update({
      where: { id: membre.id },
      data: {
        ...(noves && { rolId: rolPrincipal(noves)!.rolId }),
        ...(body.carrec !== undefined && { carrec: body.carrec }),
        ...(body.ambit !== undefined && { ambit: ambitPerDesar(body.ambit) }),
        ...(body.validDesde !== undefined && { validDesde: body.validDesde }),
        ...(body.validFins !== undefined && { validFins: body.validFins }),
        ...(body.suspes !== undefined && { suspes: body.suspes, suspesAt: body.suspes ? new Date() : null, ...(body.suspes ? {} : { suspesMotiu: null }) }),
        ...(body.suspesMotiu !== undefined && (body.suspes ?? membre.suspes) && { suspesMotiu: body.suspesMotiu || null }),
      },
    });
  });

  const camps = diffCamps(
    { carrec: membre.carrec, ambit: normalitzaAmbit(membre.ambit), validDesde: membre.validDesde, validFins: membre.validFins },
    { carrec: body.carrec, ambit: body.ambit, validDesde: body.validDesde, validFins: body.validFins }
  );
  if (noves || Object.keys(camps).length) {
    await auditParlament(perm, req, {
      action: "PARLAMENT_MEMBRE_UPDATE",
      resource: "ParlamentMembre",
      resourceId: membre.id,
      details: {
        userId: membre.userId,
        ...(noves && { rols: `${resumAssignacions(abansRols)}→${resumAssignacions(noves)}` }),
        ...(noves && membre.rolId !== rolPrincipal(noves)!.rolId && { from: membre.rol.nom, to: noves.find((n) => n.rolId === rolPrincipal(noves!)!.rolId)!.rolNom }),
        ...camps,
      },
      severity: "WARN",
    });
  }
  if (body.suspes !== undefined && body.suspes !== membre.suspes) {
    await auditParlament(perm, req, {
      action: body.suspes ? "PARLAMENT_MEMBRE_SUSPES" : "PARLAMENT_MEMBRE_REACTIVAT",
      resource: "ParlamentMembre",
      resourceId: membre.id,
      details: { userId: membre.userId, suspes: `${membre.suspes}→${body.suspes}`, ...(body.suspesMotiu && { motiu: "(text)" }) },
      severity: "WARN",
    });
  }

  const actualitzat = await carregaMembreAmbUsuari(espaiId, membre.id);
  return NextResponse.json({
    ok: true,
    membre: membreADTO(actualitzat!, { espaiActiu: access.espai.actiu, veuContacte: potParlament(access, "membres.veure_contacte"), actor }),
  });
}

/** DELETE /api/parlament/espais/[slug]/membres/[id] — treu l'accés a l'espai. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "membres.treure");
  if (!perm.ok) return perm.response;
  const { session, access } = perm;
  const espaiId = access.espai.id;

  const membre = await carregaMembreAmbUsuari(espaiId, params.id);
  if (!membre) return errorResponse("Membre no trobat", "NOT_FOUND", 404);
  if (membre.userId === session.user.id && !access.clioAdmin) {
    return errorResponse("No et pots treure a tu mateix", "FORBIDDEN", 403);
  }
  if (!potGestionarMembre(actorDe(access), accionsDeMembre(membre, access.espai.actiu))) {
    return respostaEscalada(perm, req, "ParlamentMembre", { resourceId: membre.id, reason: "Membre amb més permisos que els de qui el treu" }, "No pots treure un membre amb permisos que tu no tens");
  }

  // Qui surt de l'espai deixa de constar com a responsable de les seves targetes i subtasques
  const [, assignacions] = await prisma.$transaction([
    prisma.parlamentMembre.delete({ where: { id: membre.id } }),
    prisma.parlamentTascaAssignat.deleteMany({ where: { userId: membre.userId, tasca: { espaiId } } }),
    prisma.parlamentSubtasca.updateMany({ where: { assignatId: membre.userId, tasca: { espaiId } }, data: { assignatId: null } }),
  ]);

  await auditParlament(perm, req, {
    action: "PARLAMENT_MEMBRE_REMOVE",
    resource: "ParlamentMembre",
    resourceId: membre.id,
    details: {
      userId: membre.userId,
      rol: membre.rol.nom,
      rols: resumAssignacions(assignacionsADTO(membre)),
      overrides: membre.overrides.length,
      targetesDesassignades: assignacions.count,
    },
    severity: "WARN",
  });

  return NextResponse.json({ ok: true });
}
