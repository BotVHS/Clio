import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { efectiusDTO, potParlament, requireParlamentEntrada } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { ACCIONS, type EfectiusResponse, type Explicacio } from "@/lib/parlament-permisos-contracte";
import { calculaEfectius, efectiusADTO, explicaAccio, type EntradaMotor } from "@/lib/parlament-permisos-motor";
import { assignacionsADTO, entradaMotorDeMembre } from "@/lib/parlament-permisos-db";

type Params = { params: { slug: string } };

function explicacions(entrada: EntradaMotor): Record<string, Explicacio> {
  return Object.fromEntries(ACCIONS.map((a) => [a.clau, explicaAccio(entrada, a.clau)]));
}

/**
 * GET /api/parlament/espais/[slug]/permisos/efectius?membreId= — matriu de
 * permisos efectius amb l'explicació de cada acció. Sense membreId (o el propi),
 * els de l'usuari actual; d'un altre membre cal rols.veure o membres.excepcions.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentEntrada(params.slug);
  if (!perm.ok) return perm.response;
  const { access } = perm;
  const membreId = req.nextUrl.searchParams.get("membreId");

  if (!membreId || membreId === access.membre?.id) {
    const body: EfectiusResponse = { membre: null, efectius: efectiusDTO(access), explicacions: explicacions(access.motor) };
    return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
  }

  if (!potParlament(access, "rols.veure") && !potParlament(access, "membres.excepcions")) {
    return errorResponse("No tens permís per veure els permisos d'altres membres", "FORBIDDEN", 403);
  }
  const r = await entradaMotorDeMembre(access.espai, membreId);
  if (!r) return errorResponse("Membre no trobat", "NOT_FOUND", 404);
  const ef = calculaEfectius(r.entrada);

  await auditParlament(perm, req, {
    action: "PARLAMENT_PERMISOS_VIEW",
    resource: "ParlamentMembre",
    resourceId: r.row.id,
    details: { userId: r.row.userId },
  });

  const body: EfectiusResponse = {
    membre: {
      id: r.row.id,
      user: { id: r.row.user.id, nom: r.row.user.name, email: potParlament(access, "membres.veure_contacte") ? r.row.user.email : null },
      rols: assignacionsADTO(r.row),
      suspes: r.row.suspes,
      actiu: ef.entrar,
    },
    efectius: efectiusADTO(ef),
    explicacions: explicacions(r.entrada),
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}
