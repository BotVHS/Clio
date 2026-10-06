import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import type { OverridesListResponse } from "@/lib/parlament-permisos-contracte";
import { nomsUsuaris, overrideADTO, ambitPerDesar } from "@/lib/parlament-permisos-db";
import { carregaMembreAmbUsuari } from "@/lib/parlament-permisos-rutes";
import { overrideSchema, validaOverride, descriuOverride } from "./comu";

type Params = { params: { slug: string; id: string } };

/** GET /api/parlament/espais/[slug]/membres/[id]/overrides — excepcions de permisos d'un membre. */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["membres.excepcions", "rols.veure"]);
  if (!perm.ok) return perm.response;
  const membre = await carregaMembreAmbUsuari(perm.access.espai.id, params.id);
  if (!membre) return errorResponse("Membre no trobat", "NOT_FOUND", 404);
  const noms = await nomsUsuaris(membre.overrides.map((o) => o.creatPerId ?? ""));
  const body: OverridesListResponse = { overrides: membre.overrides.map((o) => overrideADTO(o, noms)) };
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}

/** POST /api/parlament/espais/[slug]/membres/[id]/overrides — concedeix o denega un permís concret a un membre. */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "membres.excepcions");
  if (!perm.ok) return perm.response;
  const { access, session } = perm;
  const parsed = overrideSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const membre = await carregaMembreAmbUsuari(access.espai.id, params.id);
  if (!membre) return errorResponse("Membre no trobat", "NOT_FOUND", 404);

  const o = { ...parsed.data, nivell: parsed.data.nivell ?? null, ambit: parsed.data.ambit ?? null, validDesde: parsed.data.validDesde ?? null, validFins: parsed.data.validFins ?? null, motiu: parsed.data.motiu ?? null };
  const error = await validaOverride(perm, req, membre, o);
  if (error) return error;

  const creat = await prisma.parlamentPermisOverride.create({
    data: {
      espaiId: access.espai.id,
      membreId: membre.id,
      clau: o.clau,
      efecte: o.efecte,
      nivell: o.nivell,
      ambit: ambitPerDesar(o.ambit),
      validDesde: o.validDesde,
      validFins: o.validFins,
      motiu: o.motiu || null,
      creatPerId: session.user.id,
    },
  });
  await auditParlament(perm, req, {
    action: "PARLAMENT_MEMBRE_OVERRIDE_CREATE",
    resource: "ParlamentPermisOverride",
    resourceId: creat.id,
    details: { membreId: membre.id, userId: membre.userId, despres: descriuOverride(o) },
    severity: "WARN",
  });
  const noms = await nomsUsuaris([session.user.id]);
  return NextResponse.json({ override: overrideADTO(creat, noms) }, { status: 201 });
}
