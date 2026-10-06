import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { actorDe, potParlament, requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { esConflicteUnic } from "@/lib/parlament-espai-db";
import { PARLAMENT_CARRECS } from "@/lib/parlament-espai-permissions";
import type { MembresListResponse } from "@/lib/parlament-permisos-contracte";
import { potAtorgarRol } from "@/lib/parlament-permisos-motor";
import { ambitPerDesar, colorRol, membreADTO, rolPrincipal } from "@/lib/parlament-permisos-db";
import {
  MEMBRE_AMB_USUARI_SELECT,
  ambitSchema,
  assignacioSchema,
  carregaMembresAmbUsuari,
  dataSchema,
  dataFinsSchema,
  resumAssignacions,
  respostaEscalada,
  vigenciaValida,
} from "@/lib/parlament-permisos-rutes";

type Params = { params: { slug: string } };

/** GET /api/parlament/espais/[slug]/membres — membres de l'espai amb rols, àmbits, vigència i estat. */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "membres.veure");
  if (!perm.ok) return perm.response;
  const { access } = perm;
  const actor = actorDe(access);
  const veuContacte = potParlament(access, "membres.veure_contacte");

  const [files, rols] = await Promise.all([
    carregaMembresAmbUsuari(access.espai.id),
    prisma.parlamentRol.findMany({
      where: { espaiId: access.espai.id },
      select: { id: true, nom: true, color: true, prioritat: true, sistema: true, permisos: true },
      orderBy: [{ sistema: "desc" }, { prioritat: "desc" }, { nom: "asc" }],
    }),
  ]);
  const body: MembresListResponse = {
    membres: files.map((m) => membreADTO(m, { espaiActiu: access.espai.actiu, veuContacte, actor })),
    rols: rols.map((r) => ({ id: r.id, nom: r.nom, color: colorRol(r.color), prioritat: r.prioritat, sistema: r.sistema, potAssignar: potAtorgarRol(actor, r) })),
    potAfegir: potParlament(access, "membres.afegir"),
    potEditar: potParlament(access, "membres.editar"),
    potSuspendre: potParlament(access, "membres.suspendre"),
    potExcepcions: potParlament(access, "membres.excepcions"),
    veuContacte,
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}

const bodySchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(200),
    rols: z.array(assignacioSchema).min(1).max(20).optional(),
    rolId: z.string().min(1).max(64).optional(),
    carrec: z.enum(PARLAMENT_CARRECS).default("ALTRE"),
    ambit: ambitSchema,
    validDesde: dataSchema,
    validFins: dataFinsSchema,
  })
  .refine((b) => !!b.rols?.length || !!b.rolId, { message: "Cal almenys un rol" });

/**
 * POST /api/parlament/espais/[slug]/membres — afegeix un usuari de Clio que ja
 * existeix (el Parlament no té comptes exclusius), amb un o més rols. Mai
 * comptes exclusius de municipi ni "només MCP".
 */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "membres.afegir");
  if (!perm.ok) return perm.response;
  const { access, session } = perm;
  const espaiId = access.espai.id;
  const actor = actorDe(access);

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const body = parsed.data;
  if (!vigenciaValida(body.validDesde, body.validFins)) return errorResponse("La data d'inici és posterior a la de fi", "VALIDATION_ERROR", 400);
  const assignacions = body.rols?.length ? body.rols : [{ rolId: body.rolId!, ambit: undefined, validDesde: undefined, validFins: undefined }];
  if (new Set(assignacions.map((a) => a.rolId)).size !== assignacions.length) return errorResponse("Rol repetit", "VALIDATION_ERROR", 400);
  if (assignacions.some((a) => !vigenciaValida(a.validDesde, a.validFins))) return errorResponse("Vigència d'un rol invàlida", "VALIDATION_ERROR", 400);

  const rols = await prisma.parlamentRol.findMany({
    where: { espaiId, id: { in: assignacions.map((a) => a.rolId) } },
    select: { id: true, nom: true, sistema: true, permisos: true, prioritat: true },
  });
  if (rols.length !== assignacions.length) return errorResponse("Rol no trobat", "NOT_FOUND", 404);
  const perId = new Map(rols.map((r) => [r.id, r]));
  for (const a of assignacions) {
    const r = perId.get(a.rolId)!;
    if (!potAtorgarRol(actor, r, a.ambit ?? body.ambit ?? null)) {
      return respostaEscalada(perm, req, "ParlamentMembre", { rolId: r.id, reason: "Rol amb més permisos que els de qui l'assigna" }, "No pots assignar un rol amb permisos que tu no tens");
    }
  }

  const user = await prisma.user.findUnique({
    where: { email: body.email },
    select: { id: true, active: true, municipiOnly: true, mcpOnly: true },
  });
  if (!user || !user.active) return errorResponse("No hi ha cap usuari actiu de Clio amb aquest email", "NOT_FOUND", 404);
  if (user.municipiOnly || user.mcpOnly) {
    return errorResponse("Aquest compte no és un usuari de Clio i no pot accedir al Parlament", "VALIDATION_ERROR", 400);
  }

  const principal = rolPrincipal(rols.map((r) => ({ rolId: r.id, prioritat: r.prioritat })))!;
  const membre = await prisma.parlamentMembre
    .create({
      data: {
        espaiId,
        userId: user.id,
        rolId: principal.rolId,
        carrec: body.carrec,
        ambit: ambitPerDesar(body.ambit),
        validDesde: body.validDesde ?? null,
        validFins: body.validFins ?? null,
        rols: {
          create: assignacions.map((a) => ({
            rolId: a.rolId,
            ambit: ambitPerDesar(a.ambit),
            validDesde: a.validDesde ?? null,
            validFins: a.validFins ?? null,
            creatPerId: session.user.id,
          })),
        },
      },
      select: MEMBRE_AMB_USUARI_SELECT,
    })
    .catch((e) => {
      if (esConflicteUnic(e)) return null;
      throw e;
    });
  if (!membre) return errorResponse("Aquest usuari ja és membre de l'espai", "CONFLICT", 409);

  await auditParlament(perm, req, {
    action: "PARLAMENT_MEMBRE_ADD",
    resource: "ParlamentMembre",
    resourceId: membre.id,
    details: {
      userId: user.id,
      rol: membre.rol.nom,
      rols: resumAssignacions(assignacions.map((a) => ({ ...a, rolNom: perId.get(a.rolId)!.nom }))),
      carrec: body.carrec,
      ...(body.ambit && { ambit: JSON.stringify(body.ambit) }),
      ...((body.validDesde || body.validFins) && { vigencia: `${body.validDesde?.toISOString().slice(0, 10) ?? ""}..${body.validFins?.toISOString().slice(0, 10) ?? ""}` }),
    },
    severity: "WARN",
  });

  return NextResponse.json(
    { membre: membreADTO(membre, { espaiActiu: access.espai.actiu, veuContacte: potParlament(access, "membres.veure_contacte"), actor }) },
    { status: 201 }
  );
}
