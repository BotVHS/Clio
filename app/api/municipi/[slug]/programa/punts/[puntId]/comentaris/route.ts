import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { crearComentari, llistarComentaris } from "@/lib/programa/servei";

type Params = { params: { slug: string; puntId: string } };

export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) =>
    NextResponse.json(await llistarComentaris(actor, params.puntId, { elementId: req.nextUrl.searchParams.get("elementId") || undefined }))
  );
}

export async function POST(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const b = await llegirJson<{ text: string; elementId?: string | null }>(req);
    return NextResponse.json(await crearComentari(actor, params.puntId, { text: b.text, elementId: b.elementId ?? null }), { status: 201 });
  });
}
