import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { desarTextDefinitiu } from "@/lib/programa/servei";

type Params = { params: { slug: string; puntId: string } };

export async function PUT(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const b = await llegirJson<{ text: string; motiu?: string | null; versioBase?: number; origen?: "MANUAL" | "IA" }>(req);
    return NextResponse.json(
      await desarTextDefinitiu(actor, params.puntId, {
        text: b.text,
        motiu: b.motiu,
        versioBase: typeof b.versioBase === "number" ? b.versioBase : undefined,
        origen: b.origen === "IA" ? "IA" : "MANUAL",
      })
    );
  });
}
