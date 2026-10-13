import { NextResponse, type NextRequest } from "next/server";
import { guarda } from "@/lib/atles-api";
import { llegeixConfiguracio } from "@/lib/atles-configuracio";

export const dynamic = "force-dynamic";

/** GET /api/atles/configuracio — tots els catàlegs editables i els paràmetres. */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  return NextResponse.json(await llegeixConfiguracio());
}
