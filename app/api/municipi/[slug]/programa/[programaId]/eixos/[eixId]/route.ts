import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { actualitzarEix, eliminarEix } from "@/lib/programa/servei";

type Params = { params: { slug: string; programaId: string; eixId: string } };

export async function PATCH(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const b = await llegirJson<{ nom?: string; descripcio?: string | null; color?: string | null }>(req);
    await actualitzarEix(actor, params.programaId, params.eixId, { nom: b.nom, descripcio: b.descripcio, color: b.color });
    return NextResponse.json({ ok: true });
  });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    await eliminarEix(actor, params.programaId, params.eixId);
    return NextResponse.json({ ok: true });
  });
}
