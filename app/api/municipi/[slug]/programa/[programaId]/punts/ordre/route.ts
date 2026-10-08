import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { ProgramaError, ordenarPunts } from "@/lib/programa/servei";

type Params = { params: { slug: string; programaId: string } };

export async function PUT(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const { items } = await llegirJson<{ items?: unknown }>(req);
    if (!Array.isArray(items)) throw new ProgramaError("Llista no vàlida", "BAD_INPUT");
    const net = items.map((it) => {
      const o = (it ?? {}) as { id?: unknown; eixId?: unknown; ordre?: unknown };
      if (typeof o.id !== "string") throw new ProgramaError("Llista no vàlida", "BAD_INPUT");
      return { id: o.id, eixId: typeof o.eixId === "string" && o.eixId ? o.eixId : null, ordre: Math.max(0, Math.floor(Number(o.ordre) || 0)) };
    });
    await ordenarPunts(actor, params.programaId, net);
    return NextResponse.json({ ok: true });
  });
}
