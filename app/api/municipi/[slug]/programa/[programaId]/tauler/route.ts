import { NextRequest, NextResponse } from "next/server";
import { ambActor } from "@/lib/programa/api";
import { tauler } from "@/lib/programa/servei";

type Params = { params: { slug: string; programaId: string } };

export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => NextResponse.json(await tauler(actor, params.programaId)));
}
