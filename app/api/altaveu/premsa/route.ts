import { NextRequest, NextResponse } from "next/server";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import { cercaPremsa } from "@/lib/altaveu/fonts/premsa";

export const dynamic = "force-dynamic";

/**
 * GET /api/altaveu/premsa?q=&quin=tot|premsa|xarxes — (E9) notícies de Premsa i
 * publicacions de Xarxes per fer targetes de titulars i tuits. Només el que
 * l'usuari pot veure (permisos globals `premsa` i `xarxes-socials`).
 */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const sp = req.nextUrl.searchParams;
  const quin = sp.get("quin") === "premsa" ? "premsa" : sp.get("quin") === "xarxes" ? "xarxes" : "tot";
  return NextResponse.json(await cercaPremsa(r.ctx, sp.get("q") ?? "", quin));
}
