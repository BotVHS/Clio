/**
 * POST /api/dia-d/eleccions/[id]/simulacre — simulacre d'escalada (diad.coordinacio EDIT):
 * crea una sol·licitud de PROVA a una mesa per comprovar la cadena de coordinadors abans del
 * dia. S'escala encara que l'elecció no estigui en directe (clientId "simulacre-…").
 */
import { NextRequest } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { simulacreSchema } from "@/lib/diad-schemas";
import { carregaEleccio, coordinacionsActives, cosInvalid, json, llegeixJson, metaReq, noTrobat, ubicacioMesa } from "@/lib/diad";
import { cadenaEscalada } from "@/lib/diad-core";
import { creaSollicitud } from "@/lib/diad-triatge";
import { PREFIX_SIMULACRE } from "@/lib/diad-escalat";
import { etiquetaAmbit } from "@/lib/diad-territori";
import type { SimulacreResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.coordinacio", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = simulacreSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const mesa = await prisma.diaDMesa.findFirst({ where: { id: parsed.data.mesaId, eleccioId: e.id }, include: { colegi: { select: { nom: true } } } });
  if (!mesa) return noTrobat("Mesa");
  const u = { ...ubicacioMesa(mesa), municipiIne: mesa.municipiIne };
  const { sollicitud } = await creaSollicitud(e, {
    clientId: `${PREFIX_SIMULACRE}${crypto.randomUUID()}`,
    tipus: "ALTRES",
    ubicacio: u,
    descripcio: "[SIMULACRE] Sol·licitud de prova per verificar la cadena d'escalada. Resol-la quan l'hagis rebut.",
    creadaPerUserId: user.id,
    prioritat: parsed.data.prioritat ?? "URGENT",
  });
  const coords = await coordinacionsActives(e.id);
  const persones = new Map((await prisma.diaDPersona.findMany({ where: { id: { in: coords.map((c) => c.personaId) } }, select: { id: true, nom: true } })).map((p) => [p.id, p.nom]));
  const cadena = cadenaEscalada(u, coords, new Date()).map((g) => ({
    ambit: { ...g.ambit, etiqueta: etiquetaAmbit(g.ambit, g.ambit.colegiId === mesa.colegiId ? mesa.colegi?.nom : null) },
    coordinadors: g.coordinadors.map((p) => ({ personaId: p, nom: persones.get(p) ?? "—" })),
  }));
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_SIMULACRE", resource: "DiaDSollicitud", resourceId: sollicitud.id, details: { eleccioId: e.id, mesaId: mesa.id, nivellInicial: sollicitud.nivellActual }, ...metaReq(req) });
  return json<SimulacreResposta>({ sollicitudId: sollicitud.id, nivellInicial: sollicitud.nivellActual, cadena }, { status: 201 });
}
