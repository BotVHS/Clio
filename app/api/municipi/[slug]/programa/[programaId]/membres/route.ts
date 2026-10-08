import { NextRequest, NextResponse } from "next/server";
import { ambActor } from "@/lib/programa/api";
import { obtenirPrograma } from "@/lib/programa/servei";

type Params = { params: { slug: string; programaId: string } };

/**
 * Equip del programa: els membres de l'espai municipal amb accés al mòdul
 * (la composició es gestiona a Configuració → Membres i rols de l'espai).
 */
export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => NextResponse.json((await obtenirPrograma(actor, params.programaId)).membres));
}
