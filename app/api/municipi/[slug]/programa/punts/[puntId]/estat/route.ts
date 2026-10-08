import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { canviarEstatPunt } from "@/lib/programa/servei";
import type { PuntEstatT } from "@/lib/programa/constants";

type Params = { params: { slug: string; puntId: string } };

export async function POST(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const b = await llegirJson<{ estat: PuntEstatT; comentari?: string | null }>(req);
    return NextResponse.json(await canviarEstatPunt(actor, params.puntId, { estat: b.estat, comentari: b.comentari }));
  });
}
