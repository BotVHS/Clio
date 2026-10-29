import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { NO_STORE, requireReunioApi } from "@/lib/municipi-reunions-access";
import { suggerirGrups, type Bandol } from "@/lib/municipi-reunions";

type Params = { params: { slug: string; id: string } };

/** Proposta de blocs per bàndol (no desa res). */
export async function POST(_req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const ps = await prisma.municipiReunioParticipant.findMany({ where: { reunioId: params.id }, select: { id: true, bandol: true } });
  return NextResponse.json(suggerirGrups(ps.map((p) => ({ id: p.id, bandol: p.bandol as Bandol }))), { headers: NO_STORE });
}
