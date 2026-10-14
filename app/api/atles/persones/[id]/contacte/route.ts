import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { desxifraContacte } from "@/lib/atles-contacte";
import { auditAtles, foraAbast, guarda, noTrobat, potVeurePersona } from "@/lib/atles-api";
import type { AtlesPersonaContacte } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * GET /api/atles/persones/[id]/contacte — telèfon i correu (dades de l'art. 9 RGPD).
 * Només amb atles.persones VIEW i dins l'abast; CADA consulta queda auditada
 * (botó "Mostrar" de la UI, no als llistats).
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.persones", "VIEW");
  if (!g.ok) return g.response;
  const p = await prisma.atlesPersona.findUnique({ where: { id: params.id }, select: { ambitId: true, telefon: true, email: true, anonimitzada: true } });
  if (!p || p.anonimitzada) return noTrobat("Persona");
  if (!potVeurePersona(g.ctx, p.ambitId)) return foraAbast();
  await auditAtles(g.ctx, "ATLES_PERSONA_CONTACTE_VIEW", "AtlesPersona", params.id, { telefon: !!p.telefon, correu: !!p.email });
  const resposta: AtlesPersonaContacte = { telefon: desxifraContacte(p.telefon, "telefon"), email: desxifraContacte(p.email, "email") };
  return NextResponse.json(resposta, { headers: { "Cache-Control": "no-store" } });
}
