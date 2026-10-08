import { NextRequest, NextResponse } from "next/server";
import { ambActor } from "@/lib/programa/api";
import { llistarActivitat } from "@/lib/programa/servei";

type Params = { params: { slug: string; programaId: string } };

export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const sp = req.nextUrl.searchParams;
    const limit = Number(sp.get("limit"));
    return NextResponse.json(
      await llistarActivitat(actor, params.programaId, {
        puntId: sp.get("puntId") || undefined,
        cursor: sp.get("cursor") || undefined,
        limit: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : undefined,
      })
    );
  });
}
