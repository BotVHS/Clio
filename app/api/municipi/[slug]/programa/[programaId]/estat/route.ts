import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { ProgramaError, canviarEstatPrograma } from "@/lib/programa/servei";
import { PROGRAMA_ESTATS, type ProgramaEstatT } from "@/lib/programa/constants";

type Params = { params: { slug: string; programaId: string } };

export async function POST(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const { estat } = await llegirJson<{ estat?: string }>(req);
    if (!estat || !PROGRAMA_ESTATS.includes(estat as ProgramaEstatT)) throw new ProgramaError("Estat no vàlid", "BAD_INPUT");
    return NextResponse.json(await canviarEstatPrograma(actor, params.programaId, estat as ProgramaEstatT));
  });
}
