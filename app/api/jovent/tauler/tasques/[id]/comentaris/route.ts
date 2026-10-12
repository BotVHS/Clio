import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { auditJovent, requireJoventTaulerApi } from "@/lib/jovent-tauler-access";
import { carregaTasca } from "@/lib/jovent-tauler-db";

const schema = z.object({ text: z.string().trim().min(1).max(5000) });

/** POST — comenta una targeta. Retorna el detall actualitzat. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await requireJoventTaulerApi("comentar");
  if (!perm.ok) return perm.response;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);

  const tasca = await prisma.joventTasca.findFirst({ where: { id: params.id }, select: { id: true } });
  if (!tasca) return errorResponse("Targeta no trobada", "NOT_FOUND", 404);

  const comentari = await prisma.joventTascaComentari.create({ data: { tascaId: tasca.id, autorId: perm.session.user.id, text: parsed.data.text }, select: { id: true } });
  await auditJovent(perm, req, {
    action: "JOVENT_TASCA_COMENTARI_CREATE", resource: "JoventTascaComentari", resourceId: comentari.id,
    details: { tascaId: tasca.id, longitud: parsed.data.text.length },
  });
  return NextResponse.json(await carregaTasca(tasca.id), { status: 201 });
}
