import { NextRequest, NextResponse } from "next/server";
import { ambActor } from "@/lib/programa/api";
import { votarIdea } from "@/lib/programa/servei";

type Params = { params: { slug: string; elementId: string } };

/** Alterna el vot de l'usuari a una idea. */
export async function POST(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => NextResponse.json(await votarIdea(actor, params.elementId)));
}
