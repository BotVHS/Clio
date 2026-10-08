import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { actualitzarPrograma, eliminarPrograma, obtenirPrograma, type ActualitzarProgramaInput } from "@/lib/programa/servei";

type Params = { params: { slug: string; programaId: string } };

const CAMPS: (keyof ActualitzarProgramaInput)[] = ["titol", "lema", "capLlistaNom", "dataEleccions", "textIntroduccio", "resumExecutiu", "dadesMunicipi", "configuracio"];

export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => NextResponse.json(await obtenirPrograma(actor, params.programaId)));
}

export async function PATCH(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const body = await llegirJson(req);
    const input: Record<string, unknown> = {};
    for (const k of CAMPS) if (k in body) input[k] = body[k];
    return NextResponse.json(await actualitzarPrograma(actor, params.programaId, input as ActualitzarProgramaInput));
  });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    await eliminarPrograma(actor, params.programaId);
    return NextResponse.json({ ok: true });
  });
}
