import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";
import { carregaTasca } from "@/lib/municipi-tauler-db";

const schema = z.object({ text: z.string().trim().min(1).max(5000) });

/** POST — comenta una targeta. Retorna el detall actualitzat. */
export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "tauler", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);

  const tasca = await prisma.municipiTasca.findFirst({ where: { id: params.id, espaiId }, select: { id: true } });
  if (!tasca) return errorResponse("Targeta no trobada", "NOT_FOUND", 404);

  await prisma.municipiTascaComentari.create({ data: { tascaId: tasca.id, autorId: perm.session.user.id, text: parsed.data.text } });
  return NextResponse.json(await carregaTasca(espaiId, tasca.id, canMunicipi(perm.access, "decrets", "VIEW")), { status: 201 });
}
