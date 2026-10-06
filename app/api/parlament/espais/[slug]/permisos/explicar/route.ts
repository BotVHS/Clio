import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { potParlament, requireParlamentEntrada } from "@/lib/parlament-espai-access";
import { esAccio } from "@/lib/parlament-permisos-contracte";
import { explicaAccio } from "@/lib/parlament-permisos-motor";
import { entradaMotorDeMembre } from "@/lib/parlament-permisos-db";

type Params = { params: { slug: string } };

/**
 * GET /api/parlament/espais/[slug]/permisos/explicar?membreId=&accio=&organ=&tipologia=
 * — per què un membre pot (o no) fer una acció, opcionalment sobre un òrgan o
 * una tipologia concrets. Sense membreId, l'usuari actual.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentEntrada(params.slug);
  if (!perm.ok) return perm.response;
  const { access } = perm;
  const sp = req.nextUrl.searchParams;
  const accio = sp.get("accio");
  if (!esAccio(accio)) return errorResponse("Acció desconeguda", "VALIDATION_ERROR", 400);
  const organ = sp.get("organ")?.slice(0, 40) || undefined;
  const tipologia = sp.get("tipologia")?.slice(0, 20) || undefined;
  const ctx = organ || tipologia ? { organ, tipologia } : undefined;
  const membreId = sp.get("membreId");

  if (!membreId || membreId === access.membre?.id) {
    return NextResponse.json({ explicacio: explicaAccio(access.motor, accio, ctx) });
  }
  if (!potParlament(access, "rols.veure") && !potParlament(access, "membres.excepcions")) {
    return errorResponse("No tens permís per veure els permisos d'altres membres", "FORBIDDEN", 403);
  }
  const r = await entradaMotorDeMembre(access.espai, membreId);
  if (!r) return errorResponse("Membre no trobat", "NOT_FOUND", 404);
  return NextResponse.json({ explicacio: explicaAccio(r.entrada, accio, ctx) }, { headers: { "Cache-Control": "private, no-store" } });
}
