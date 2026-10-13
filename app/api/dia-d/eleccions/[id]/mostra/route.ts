/**
 * POST /api/dia-d/eleccions/[id]/mostra — mostra estratificada de meses per al recompte ràpid
 * (PVT, metodologia NDI/OSCE): estrat = comarca × mida del municipi. Reproduïble amb `sembra`.
 * Amb `marcaPrioritaries: true` marca les meses de la mostra com a prioritàries per garantir-ne
 * la cobertura. Permís diad EDIT.
 */
import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { carregaEleccio, cosInvalid, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import { codiMesa, seleccionaMostra } from "@/lib/diad-core";
import { resolAmbitMunicipi } from "@/lib/diad-territori";
import type { MostraResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

const schema = z.object({
  n: z.number().int().min(10).max(5000),
  sembra: z.number().int().min(0).max(2_147_483_647).optional(),
  marcaPrioritaries: z.boolean().optional(),
});

/** Mida del municipi per estratificar. */
function midaMunicipi(poblacio: number | null): string {
  if (poblacio == null) return "?";
  if (poblacio <= 1000) return "XS";
  if (poblacio <= 10_000) return "S";
  if (poblacio <= 50_000) return "M";
  return "L";
}

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = schema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const { n, marcaPrioritaries } = parsed.data;
  const sembra = parsed.data.sembra ?? Math.floor(Math.random() * 2_147_483_647);
  const meses = await prisma.diaDMesa.findMany({ where: { eleccioId: e.id }, select: { id: true, municipiIne: true, districte: true, seccio: true, mesa: true, comarcaCodi: true } });
  const estrat = (m: (typeof meses)[number]) => `${m.comarcaCodi ?? "?"}·${midaMunicipi(resolAmbitMunicipi(m.municipiIne).poblacio)}`;
  const mostra = seleccionaMostra(meses, n, estrat, sembra);
  let marcades = 0;
  if (marcaPrioritaries && mostra.length) {
    marcades = (await prisma.diaDMesa.updateMany({ where: { id: { in: mostra.map((m) => m.id) } }, data: { prioritaria: true } })).count;
  }
  const estrats: Record<string, number> = {};
  for (const m of mostra) estrats[estrat(m)] = (estrats[estrat(m)] ?? 0) + 1;
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_MOSTRA_PVT", resource: "DiaDEleccio", resourceId: e.id, details: { n, seleccionades: mostra.length, sembra, marcades }, ...metaReq(req) });
  return json<MostraResposta>({ sembra, n: mostra.length, meses: mostra.map((m) => ({ id: m.id, codi: codiMesa(m), municipiIne: m.municipiIne, estrat: estrat(m) })), estrats, marcades });
}
