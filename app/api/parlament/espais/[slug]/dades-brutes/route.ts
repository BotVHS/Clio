import { NextRequest, NextResponse } from "next/server";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { estadistiquesRaw, llistaRaw } from "@/lib/parlament-raw";
import { resumDocuments } from "@/lib/parlament-documents";

type Params = { params: { slug: string } };

/**
 * GET /api/parlament/espais/[slug]/dades-brutes?font=&q=&cursor=&limit=
 * Arxiu en brut de parlament.cat (comú a tots els espais): estadístiques per
 * font, llista paginada i resum dels documents de l'espai. Guard:
 * configuracio.dades_brutes (GESTIONAR).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "configuracio.dades_brutes");
  if (!perm.ok) return perm.response;
  const sp = req.nextUrl.searchParams;
  const cursor = sp.get("cursor");
  const [estadistiques, llista, documents] = await Promise.all([
    estadistiquesRaw(),
    llistaRaw({ font: sp.get("font")?.slice(0, 40) || null, q: sp.get("q")?.slice(0, 200) || null, cursor: cursor?.slice(0, 64) || null, limit: parseInt(sp.get("limit") ?? "50", 10) || 50 }),
    resumDocuments(perm.access.espai.id),
  ]);
  if (!cursor) {
    await auditParlament(perm, req, { action: "PARLAMENT_DADES_BRUTES_VIEW", resource: "ParlamentFontRaw", details: { font: sp.get("font")?.slice(0, 40) ?? null } });
  }
  return NextResponse.json({ estadistiques, ...llista, documents });
}
