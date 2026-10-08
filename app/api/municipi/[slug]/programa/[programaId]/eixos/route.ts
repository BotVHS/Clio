import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { crearEix, obtenirPrograma } from "@/lib/programa/servei";

type Params = { params: { slug: string; programaId: string } };

export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => NextResponse.json((await obtenirPrograma(actor, params.programaId)).eixos));
}

export async function POST(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const b = await llegirJson<{ nom: string; descripcio?: string | null; color?: string | null }>(req);
    return NextResponse.json(await crearEix(actor, params.programaId, { nom: b.nom, descripcio: b.descripcio, color: b.color }), { status: 201 });
  });
}
