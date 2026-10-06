import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import type { SimularResponse } from "@/lib/parlament-permisos-contracte";
import { calculaEfectius, efectiusADTO } from "@/lib/parlament-permisos-motor";
import { entradaMotorDeMembre } from "@/lib/parlament-permisos-db";

type Params = { params: { slug: string } };

/**
 * GET /api/parlament/espais/[slug]/permisos/simular?rolId=a&rolId=b | ?membreId=
 * — permisos efectius d'un o més rols (unió) o d'un membre, per al mode
 * «veure com» (previsualització de només lectura a la UI). El servidor
 * continua aplicant els permisos reals de qui previsualitza.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "rols.simular");
  if (!perm.ok) return perm.response;
  const { access } = perm;
  const sp = req.nextUrl.searchParams;
  const rolIds = Array.from(new Set(sp.getAll("rolId").filter(Boolean))).slice(0, 20);
  const membreId = sp.get("membreId");

  let body: SimularResponse;
  if (membreId) {
    const r = await entradaMotorDeMembre(access.espai, membreId);
    if (!r) return errorResponse("Membre no trobat", "NOT_FOUND", 404);
    // Com a membre (sense privilegis globals d'administrador): el que veuria de l'espai
    body = { etiqueta: `Membre ${r.row.user.name ?? ""}`.trim(), efectius: efectiusADTO(calculaEfectius({ ...r.entrada, master: false, clioAdmin: false })) };
  } else if (rolIds.length) {
    const rols = await prisma.parlamentRol.findMany({
      where: { espaiId: access.espai.id, id: { in: rolIds } },
      select: { id: true, nom: true, sistema: true, prioritat: true, permisos: true },
    });
    if (rols.length !== rolIds.length) return errorResponse("Rol no trobat", "NOT_FOUND", 404);
    const ef = calculaEfectius({
      master: false,
      clioAdmin: false,
      espaiActiu: true,
      membre: { id: "simulacio", assignacions: rols.map((rol) => ({ rol })), overrides: [] },
    });
    body = { etiqueta: `${rols.length === 1 ? "Rol" : "Rols"} ${rols.map((r) => r.nom).join(" + ")}`, efectius: efectiusADTO(ef) };
  } else {
    return errorResponse("Indica rolId o membreId", "VALIDATION_ERROR", 400);
  }

  await auditParlament(perm, req, {
    action: "PARLAMENT_PERMISOS_SIMULAR",
    resource: membreId ? "ParlamentMembre" : "ParlamentRol",
    resourceId: membreId ?? rolIds.join(",").slice(0, 200),
    details: { ...(membreId ? { membreId } : { rols: rolIds.length }) },
  });
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}
