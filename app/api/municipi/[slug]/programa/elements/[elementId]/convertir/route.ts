import { NextRequest, NextResponse } from "next/server";
import { ambActor } from "@/lib/programa/api";
import { convertirAMesura } from "@/lib/programa/servei";

type Params = { params: { slug: string; elementId: string } };

/** Converteix una idea o demanda en mesura (body opcional: puntId, titol, contingut). */
export async function POST(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const b = ((await req.json().catch(() => null)) ?? {}) as { puntId?: string | null; titol?: string; contingut?: string | null };
    return NextResponse.json(
      await convertirAMesura(actor, params.elementId, {
        puntId: typeof b.puntId === "string" ? b.puntId : undefined,
        titol: typeof b.titol === "string" && b.titol.trim() ? b.titol : undefined,
        contingut: typeof b.contingut === "string" ? b.contingut : undefined,
      }),
      { status: 201 }
    );
  });
}
