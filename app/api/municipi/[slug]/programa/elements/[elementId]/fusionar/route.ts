import { NextRequest, NextResponse } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { ProgramaError, fusionarIdees } from "@/lib/programa/servei";

type Params = { params: { slug: string; elementId: string } };

export async function POST(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const { ambIds } = await llegirJson<{ ambIds?: unknown }>(req);
    if (!Array.isArray(ambIds) || !ambIds.length || ambIds.length > 50 || !ambIds.every((x) => typeof x === "string")) {
      throw new ProgramaError("Cal indicar les idees a fusionar", "BAD_INPUT");
    }
    const ids = Array.from(new Set(ambIds as string[])).filter((x) => x !== params.elementId);
    if (!ids.length) throw new ProgramaError("Cal indicar les idees a fusionar", "BAD_INPUT");
    return NextResponse.json(await fusionarIdees(actor, params.elementId, ids));
  });
}
