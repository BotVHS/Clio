import { NextResponse, type NextRequest } from "next/server";
import { guarda, noTrobat } from "@/lib/atles-api";
import { eleccioDe } from "@/lib/atles-dades";
import { prisma } from "@/lib/prisma";
import { ajustosCalendari, calculaCalendari } from "@/lib/atles-calendari";
import { parametresDe } from "@/lib/atles-model";
import type { AtlesCalendariResposta } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/** GET /api/atles/calendari?eleccio= — calendari electoral parametritzat amb comptador enrere. */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const e = await eleccioDe(req.nextUrl.searchParams.get("eleccio")?.slice(0, 64) || null);
  if (!e) return noTrobat("Elecció");
  const params = parametresDe(await prisma.atlesParametre.findMany({ select: { clau: true, valor: true } }));
  const ajustos = ajustosCalendari(e.calendari, params.diesConvocatoria);
  const c = calculaCalendari(e, new Date(), ajustos);
  const resposta: AtlesCalendariResposta = { eleccio: { id: e.id, tipus: e.tipus, nom: e.nom, data: e.data.toISOString().slice(0, 10) }, ...c };
  return NextResponse.json(resposta);
}
