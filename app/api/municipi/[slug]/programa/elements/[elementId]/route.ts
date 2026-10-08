import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { actualitzarElement, eliminarElement, obtenirElement, type ActualitzarElementInput } from "@/lib/programa/servei";
import { deleteFile } from "@/lib/drive-storage";

type Params = { params: { slug: string; elementId: string } };

export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => NextResponse.json(await obtenirElement(actor, params.elementId)));
}

export async function PATCH(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const body = await llegirJson<ActualitzarElementInput>(req);
    return NextResponse.json(await actualitzarElement(actor, params.elementId, body));
  });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const { rutaFisica } = await eliminarElement(actor, params.elementId);
    if (rutaFisica) await deleteFile(rutaFisica).catch(() => null);
    return NextResponse.json({ ok: true });
  });
}
