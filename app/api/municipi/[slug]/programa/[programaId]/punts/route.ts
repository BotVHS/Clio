import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { crearPunt, llistarPunts, type CrearPuntInput, type FiltresPunts } from "@/lib/programa/servei";
import type { PrioritatT, PuntEstatT } from "@/lib/programa/constants";

type Params = { params: { slug: string; programaId: string } };

export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const sp = req.nextUrl.searchParams;
    const f: FiltresPunts = {};
    const eixId = sp.get("eixId");
    if (eixId) f.eixId = eixId === "null" ? null : eixId;
    if (sp.get("estat")) f.estat = sp.get("estat") as PuntEstatT;
    if (sp.get("responsableId")) f.responsableId = sp.get("responsableId")!;
    if (sp.get("prioritat")) f.prioritat = sp.get("prioritat") as PrioritatT;
    if (sp.get("q")) f.q = sp.get("q")!.slice(0, 200);
    return NextResponse.json(await llistarPunts(actor, params.programaId, f));
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const body = await llegirJson<CrearPuntInput>(req);
    return NextResponse.json(await crearPunt(actor, params.programaId, body), { status: 201 });
  });
}
