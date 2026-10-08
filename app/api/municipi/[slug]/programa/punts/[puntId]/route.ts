import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { actualitzarPunt, eliminarPunt, obtenirPunt, type ActualitzarPuntInput } from "@/lib/programa/servei";

type Params = { params: { slug: string; puntId: string } };

export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => NextResponse.json(await obtenirPunt(actor, params.puntId)));
}

export async function PATCH(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const body = await llegirJson<ActualitzarPuntInput>(req);
    return NextResponse.json(await actualitzarPunt(actor, params.puntId, body));
  });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    await eliminarPunt(actor, params.puntId);
    return NextResponse.json({ ok: true });
  });
}
