import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson, llistaParam } from "@/lib/programa/api";
import { crearElement, llistarElements, type CrearElementInput, type FiltresElements } from "@/lib/programa/servei";
import type { ElementEstatT, OrigenT } from "@/lib/programa/constants";
import type { TipusElementT } from "@/lib/programa/tipus";

type Params = { params: { slug: string; programaId: string } };

export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const sp = req.nextUrl.searchParams;
    const limit = Number(sp.get("limit"));
    const f: FiltresElements = {
      puntId: sp.get("puntId") || undefined,
      incloureRelacionats: sp.get("relacionats") === "1",
      sensePunt: sp.get("sensePunt") === "1",
      tipus: llistaParam(sp.get("tipus")) as TipusElementT[] | undefined,
      estat: llistaParam(sp.get("estat")) as ElementEstatT[] | undefined,
      origen: llistaParam(sp.get("origen")) as OrigenT[] | undefined,
      assignatId: sp.get("assignatId") || undefined,
      q: sp.get("q")?.slice(0, 200) || undefined,
      cursor: sp.get("cursor") || undefined,
      limit: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : undefined,
    };
    return NextResponse.json(await llistarElements(actor, params.programaId, f));
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    // `fitxer` i `origenDetall` només els fixa el servidor (pujada / IA)
    const { fitxer: _f, origenDetall: _o, ...body } = await llegirJson<CrearElementInput>(req);
    void _f; void _o;
    return NextResponse.json(await crearElement(actor, params.programaId, body as CrearElementInput), { status: 201 });
  });
}
