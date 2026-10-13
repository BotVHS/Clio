/**
 * POST /api/public/dia-d/avisos/[mid]/llegit — acusa de lectura d'un avís ({confirmat?}:
 * «Entesos»). Estat de lectura personal: no canvia dades del Dia D, per això no s'audita.
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { avisLlegitSchema } from "@/lib/diad-schemas";
import { json, llegeixJson, noTrobat } from "@/lib/diad";
import { requireActorDiaD } from "@/lib/diad-acces";
import type { Ok } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { mid: string } };

export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  if (!a.personaId) return errorResponse("Cal una fitxa de persona", "SENSE_PERSONA", 403);
  const m = await prisma.diaDMissatge.findFirst({ where: { id: params.mid, eleccioId: a.eleccioId }, select: { id: true } });
  if (!m) return noTrobat("Avís");
  const parsed = avisLlegitSchema.safeParse((await llegeixJson(req)) ?? {});
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const ara = new Date();
  await prisma.diaDMissatgeLectura.upsert({
    where: { missatgeId_personaId: { missatgeId: m.id, personaId: a.personaId } },
    create: { missatgeId: m.id, personaId: a.personaId, llegitAt: ara, confirmatAt: parsed.data.confirmat ? ara : null },
    update: { llegitAt: ara, ...(parsed.data.confirmat ? { confirmatAt: ara } : {}) },
  });
  return json<Ok>({ ok: true });
}
