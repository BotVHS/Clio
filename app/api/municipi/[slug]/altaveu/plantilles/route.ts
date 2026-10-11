import { NextResponse } from "next/server";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { FONTS, PLANTILLES_SUBTITOLS, PLANTILLA_SUBTITOLS_LIST } from "@/lib/altaveu";
import { RETOL_BARRA, RETOL_TARGETA } from "@/lib/altaveu-ass";

type Params = { params: { slug: string } };

/**
 * GET /api/municipi/[slug]/altaveu/plantilles — plantilles de subtítols i
 * rètols i fonts (MVP: constants; Fase 2: kit de marca de l'espai).
 */
export async function GET(_req: Request, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "VIEW");
  if (!perm.ok) return perm.response;
  return NextResponse.json({
    subtitols: PLANTILLA_SUBTITOLS_LIST.map((id) => PLANTILLES_SUBTITOLS[id]),
    retols: { barra: RETOL_BARRA, targeta: RETOL_TARGETA },
    fonts: Object.values(FONTS).map((f) => ({ id: f.id, familia: f.familia, pes: f.pes, factorAss: f.factorAss, url: "/fonts/altaveu/fonts.css" })),
  });
}
