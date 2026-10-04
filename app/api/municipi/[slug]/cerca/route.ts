import { NextRequest, NextResponse } from "next/server";
import { requireMunicipiApi, canMunicipi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { cercaUniversalMunicipi } from "@/lib/municipi-cerca-universal-server";
import { FONT_CERCA_INFO, FONTS_CERCA, type CercaUniversalResponse, type FontCerca } from "@/lib/municipi-cerca-universal";

/** Cercador universal del municipi (plens, decrets, Junta de Govern i compromisos segons els permisos). */
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, [["plens", "VIEW"], ["decrets", "VIEW"], ["juntes", "VIEW"]]);
  if (!perm.ok) return perm.response;
  const t0 = Date.now();
  const sp = req.nextUrl.searchParams;
  const disponibles = FONTS_CERCA.filter((f) => canMunicipi(perm.access, FONT_CERCA_INFO[f].permis, "VIEW"));
  const demanades = (sp.get("fonts") ?? "").split(",").filter((f): f is FontCerca => (FONTS_CERCA as readonly string[]).includes(f));
  const fonts = new Set(demanades.length ? demanades.filter((f) => disponibles.includes(f)) : disponibles);
  const d = (k: string) => {
    const v = sp.get(k);
    const x = v ? new Date(v) : null;
    return x && !isNaN(x.getTime()) ? x : null;
  };
  const r = await cercaUniversalMunicipi(perm.access.espai.id, (sp.get("q") ?? "").slice(0, 300), {
    fonts, desde: d("desde"), fins: d("fins"), limit: parseInt(sp.get("limit") ?? "60", 10) || 60,
  });
  const body: CercaUniversalResponse = { ...r, fontsDisponibles: disponibles, tookMs: Date.now() - t0 };
  const q = (sp.get("q") ?? "").trim();
  if (q) {
    // Sense el text de la cerca (pot contenir noms): només la mida i les fonts
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_CERCA", resource: "Cerca",
      details: { caracters: q.length, fonts: Array.from(fonts).join(","), ambDates: !!(d("desde") || d("fins")) },
      severity: "DEBUG",
    });
  }
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}
