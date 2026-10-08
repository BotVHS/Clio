import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { ProgramaError, ordenarEixos } from "@/lib/programa/servei";

type Params = { params: { slug: string; programaId: string } };

export async function PUT(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const { ids } = await llegirJson<{ ids?: unknown }>(req);
    if (!Array.isArray(ids) || ids.length > 100 || !ids.every((x) => typeof x === "string")) throw new ProgramaError("Llista d'eixos no vàlida", "BAD_INPUT");
    await ordenarEixos(actor, params.programaId, ids as string[]);
    return NextResponse.json({ ok: true });
  });
}
