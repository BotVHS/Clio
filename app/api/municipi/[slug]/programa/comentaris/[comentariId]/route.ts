import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { actualitzarComentari, eliminarComentari } from "@/lib/programa/servei";

type Params = { params: { slug: string; comentariId: string } };

export async function PATCH(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const b = await llegirJson<{ text?: string; resolt?: boolean }>(req);
    return NextResponse.json(
      await actualitzarComentari(actor, params.comentariId, {
        text: typeof b.text === "string" ? b.text : undefined,
        resolt: typeof b.resolt === "boolean" ? b.resolt : undefined,
      })
    );
  });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    await eliminarComentari(actor, params.comentariId);
    return NextResponse.json({ ok: true });
  });
}
