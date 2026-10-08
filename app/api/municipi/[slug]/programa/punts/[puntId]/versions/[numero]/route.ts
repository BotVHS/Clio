import { NextRequest, NextResponse } from "next/server";
import { ambActor } from "@/lib/programa/api";
import { ProgramaError, obtenirVersio } from "@/lib/programa/servei";

type Params = { params: { slug: string; puntId: string; numero: string } };

export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const numero = Number(params.numero);
    if (!Number.isInteger(numero) || numero < 1) throw new ProgramaError("Número de versió no vàlid", "BAD_INPUT");
    return NextResponse.json(await obtenirVersio(actor, params.puntId, numero));
  });
}
