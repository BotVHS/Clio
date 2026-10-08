import { NextRequest, NextResponse } from "next/server";
import { ambActor } from "@/lib/programa/api";
import { llistarVersions } from "@/lib/programa/servei";

type Params = { params: { slug: string; puntId: string } };

export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => NextResponse.json(await llistarVersions(actor, params.puntId)));
}
