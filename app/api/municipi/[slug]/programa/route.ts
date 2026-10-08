import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { crearPrograma, llistarProgrames, type CrearProgramaInput } from "@/lib/programa/servei";

type Params = { params: { slug: string } };

/** Programes electorals de l'espai ({ items, potCrear }). */
export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => NextResponse.json(await llistarProgrames(actor)));
}

/** Crea un programa a l'espai (el servei comprova programa EDIT + programa.gestionar). */
export async function POST(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "EDIT", async (actor) => {
    const body = await llegirJson<CrearProgramaInput>(req);
    return NextResponse.json(await crearPrograma(actor, body), { status: 201 });
  });
}
