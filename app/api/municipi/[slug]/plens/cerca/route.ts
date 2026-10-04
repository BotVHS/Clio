import { NextRequest, NextResponse } from "next/server";
import { canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { checkRateLimit } from "@/lib/rate-limit";
import { errorResponse } from "@/lib/api-utils";
import { cercaPlens } from "@/lib/municipi-plens-cerca-server";
import type { CercaHitTipus, CercaRapidaResponse } from "@/lib/municipi-plens-cerca";

const TIPUS: CercaHitTipus[] = ["transcripcio", "ple", "decret"];
const PERIODE_RE = /^\d{4}-\d{2}$/;

/** Cerca ràpida (semàntica + literal) dins dels plens de l'espai. */
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  if (!checkRateLimit(`plens-cerca:${perm.session.user.id}`, 60, 60_000).allowed) {
    return errorResponse("Massa cerques seguides: espera un moment", "RATE_LIMITED", 429);
  }

  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim().slice(0, 300);
  if (!q) return NextResponse.json({ hits: [], tookMs: 0, plensSenseIndex: 0, mode: "hibrid" } satisfies CercaRapidaResponse);
  const tipus = (sp.get("tipus") ?? "").split(",").filter((t): t is CercaHitTipus => (TIPUS as string[]).includes(t));
  const desde = sp.get("desde");
  const fins = sp.get("fins");

  const started = Date.now();
  const r = await cercaPlens(
    perm.access.espai.id,
    q,
    {
      tipus,
      pleId: sp.get("pleId") || null,
      regidorId: sp.get("regidorId") || null,
      grupId: sp.get("grupId") || null,
      desde: desde && PERIODE_RE.test(desde) ? desde : null,
      fins: fins && PERIODE_RE.test(fins) ? fins : null,
      limit: 50,
    },
    { potDecrets: canMunicipi(perm.access, "decrets", "VIEW") }
  );
  const body: CercaRapidaResponse = { hits: r.hits, tookMs: Date.now() - started, plensSenseIndex: r.plensSenseIndex, mode: r.mode };
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_PLE_CERCA", resource: "Cerca",
    details: { caracters: q.length, resultats: r.hits.length, mode: r.mode, tipus: tipus.join(",") || null },
    severity: "DEBUG",
  });
  return NextResponse.json(body);
}
