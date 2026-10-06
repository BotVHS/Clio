import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { esNivellPermis } from "@/lib/parlament-permisos-contracte";
import { normalitzaAmbit } from "@/lib/parlament-permisos-motor";
import { ambitPerDesar, nomsUsuaris, overrideADTO } from "@/lib/parlament-permisos-db";
import { carregaMembreAmbUsuari } from "@/lib/parlament-permisos-rutes";
import { descriuOverride, overrideSchema, validaOverride, type OverrideValors } from "../comu";

type Params = { params: { slug: string; id: string; overrideId: string } };

async function carrega(espaiId: string, membreId: string, overrideId: string) {
  const membre = await carregaMembreAmbUsuari(espaiId, membreId);
  const o = membre?.overrides.find((x) => x.id === overrideId) ?? null;
  return { membre, o };
}

function valorsDe(o: { clau: string; efecte: string; nivell: string | null; ambit: unknown; validDesde: Date | null; validFins: Date | null; motiu: string | null }): OverrideValors {
  return {
    clau: o.clau,
    efecte: o.efecte === "DENEGA" ? "DENEGA" : "PERMET",
    nivell: esNivellPermis(o.nivell) ? o.nivell : null,
    ambit: normalitzaAmbit(o.ambit),
    validDesde: o.validDesde,
    validFins: o.validFins,
    motiu: o.motiu,
  };
}

/** PATCH /api/parlament/espais/[slug]/membres/[id]/overrides/[overrideId] — modifica una excepció. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "membres.excepcions");
  if (!perm.ok) return perm.response;
  const parsed = overrideSchema.partial().safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const { membre, o } = await carrega(perm.access.espai.id, params.id, params.overrideId);
  if (!membre || !o) return errorResponse("Excepció no trobada", "NOT_FOUND", 404);

  const abans = valorsDe(o);
  const b = parsed.data;
  const despres: OverrideValors = {
    clau: b.clau ?? abans.clau,
    efecte: b.efecte ?? abans.efecte,
    nivell: b.nivell !== undefined ? b.nivell : abans.nivell,
    ambit: b.ambit !== undefined ? b.ambit : abans.ambit,
    validDesde: b.validDesde !== undefined ? b.validDesde : abans.validDesde,
    validFins: b.validFins !== undefined ? b.validFins : abans.validFins,
    motiu: b.motiu !== undefined ? b.motiu ?? null : abans.motiu,
  };
  // Cal poder gestionar tant l'excepció actual com la resultant
  const error = (await validaOverride(perm, req, membre, abans)) ?? (await validaOverride(perm, req, membre, despres));
  if (error) return error;

  const upd = await prisma.parlamentPermisOverride.update({
    where: { id: o.id },
    data: {
      clau: despres.clau,
      efecte: despres.efecte,
      nivell: despres.nivell,
      ambit: ambitPerDesar(despres.ambit),
      validDesde: despres.validDesde,
      validFins: despres.validFins,
      motiu: despres.motiu || null,
    },
  });
  await auditParlament(perm, req, {
    action: "PARLAMENT_MEMBRE_OVERRIDE_UPDATE",
    resource: "ParlamentPermisOverride",
    resourceId: o.id,
    details: { membreId: membre.id, userId: membre.userId, abans: descriuOverride(abans), despres: descriuOverride(despres) },
    severity: "WARN",
  });
  const noms = await nomsUsuaris([upd.creatPerId ?? ""]);
  return NextResponse.json({ override: overrideADTO(upd, noms) });
}

/** DELETE /api/parlament/espais/[slug]/membres/[id]/overrides/[overrideId] — elimina una excepció. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "membres.excepcions");
  if (!perm.ok) return perm.response;
  const { membre, o } = await carrega(perm.access.espai.id, params.id, params.overrideId);
  if (!membre || !o) return errorResponse("Excepció no trobada", "NOT_FOUND", 404);
  const abans = valorsDe(o);
  // Treure una denegació equival a concedir: mateixa guarda que crear-la com a PERMET
  const error = await validaOverride(perm, req, membre, abans.efecte === "DENEGA" ? { ...abans, efecte: "PERMET", nivell: null } : abans);
  if (error) return error;
  await prisma.parlamentPermisOverride.delete({ where: { id: o.id } });
  await auditParlament(perm, req, {
    action: "PARLAMENT_MEMBRE_OVERRIDE_DELETE",
    resource: "ParlamentPermisOverride",
    resourceId: o.id,
    details: { membreId: membre.id, userId: membre.userId, abans: descriuOverride(abans) },
    severity: "WARN",
  });
  return NextResponse.json({ ok: true });
}
