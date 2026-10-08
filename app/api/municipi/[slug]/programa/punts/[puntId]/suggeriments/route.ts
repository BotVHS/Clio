/**
 * GET /api/municipi/[slug]/programa/punts/:puntId/suggeriments — material
 * relacionat amb el punt: activitat del municipi (plens, decrets, JGL,
 * compromisos; tipus municipi_*, url null → la UI la construeix amb el
 * basePath) i, si l'usuari el pot veure, material de Clio (cerca universal +
 * premsa), excloent el ja vinculat. Cache 10 min.
 * Resposta: { items: SuggerimentMaterial[] }
 */

import { NextResponse, type NextRequest } from "next/server";
import { ambActor } from "@/lib/programa/api";
import { materialRelacionat } from "@/lib/programa/ia";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { slug: string; puntId: string } }) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const items = await materialRelacionat(actor, params.puntId);
    return NextResponse.json({ items });
  });
}
