/**
 * GET /api/dia-d/eleccions/[id]/actes/[aid] — detall per al revisor: fotos (URL auditades),
 * valors llegits per la IA, validació, comparacions i recomptes de la mesa (diad.actes VIEW).
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { carregaEleccio, json, noTrobat } from "@/lib/diad";
import { actaDetall, includeActa } from "@/lib/diad-actes";
import type { ActaDetall } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string; aid: string } };

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.actes", "VIEW");
  if (!perm.ok) return perm.response;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const a = await prisma.diaDActa.findFirst({ where: { id: params.aid, mesa: { eleccioId: e.id } }, include: includeActa });
  if (!a) return noTrobat("Acta");
  return json<ActaDetall>(await actaDetall(a, e));
}
