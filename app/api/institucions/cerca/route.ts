import { NextRequest, NextResponse } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { filtresDeParams } from "@/lib/diputacions/cerca-core";
import { cercaInstitucions, type ModeCerca, type OrdreCerca } from "@/lib/diputacions/cerca-server";

/**
 * GET /api/institucions/cerca?q=…&tipus=licitacio,subvencio&institucio=barcelona&desDe=2024-01-01
 *   &finsA=…&importMin=…&importMax=…&any=2025&entitat=…&persona=…&procediment=…&categoria=…
 *   &mode=hibrid|text|semantic&ordre=rellevancia|data|import&limit=30&offset=0
 */
export async function GET(req: NextRequest) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;
  const sp = new URL(req.url).searchParams;
  const q = (sp.get("q") ?? "").trim().slice(0, 300);
  const mode = (["hibrid", "text", "semantic"].includes(sp.get("mode") ?? "") ? sp.get("mode") : "hibrid") as ModeCerca;
  const ordre = (["rellevancia", "data", "import"].includes(sp.get("ordre") ?? "") ? sp.get("ordre") : q ? "rellevancia" : "data") as OrdreCerca;
  try {
    const r = await cercaInstitucions({
      q,
      filtres: filtresDeParams(sp),
      mode,
      ordre,
      limit: Number(sp.get("limit")) || 30,
      offset: Number(sp.get("offset")) || 0,
    });
    return NextResponse.json(r);
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : "Error de cerca", "INTERNAL_ERROR", 500);
  }
}
