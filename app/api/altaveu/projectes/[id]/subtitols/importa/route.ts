import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireProjecte } from "@/lib/altaveu/acces";
import { LIMITS_EDICIO } from "@/lib/altaveu/edicio";
import { parseSubtitols } from "@/lib/altaveu/text/srt";

export const dynamic = "force-dynamic";

type Params = { params: { id: string } };

const MIDA_MAX = 2 * 1024 * 1024;

/**
 * POST /api/altaveu/projectes/[id]/subtitols/importa (multipart `fitxer`
 * .srt/.vtt, o text pla) — A5: llegeix el fitxer i en retorna les línies
 * (temps del fitxer). El client les lliga a un clip o a la línia de temps.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const g = await requireProjecte(params.id, "EDIT");
  if (!g.ok) return g.response;
  let text = "";
  const tipus = req.headers.get("content-type") ?? "";
  if (tipus.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    const f = form?.get("fitxer");
    if (!f || typeof f === "string") return errorResponse("Falta el fitxer", "VALIDATION_ERROR", 400);
    if (f.size > MIDA_MAX) return errorResponse("El fitxer és massa gran", "TOO_LARGE", 413);
    if (!/\.(srt|vtt)$/i.test(f.name)) return errorResponse("Només .srt o .vtt", "VALIDATION_ERROR", 400);
    text = await f.text();
  } else {
    text = await req.text();
    if (text.length > MIDA_MAX) return errorResponse("El fitxer és massa gran", "TOO_LARGE", 413);
  }
  const linies = parseSubtitols(text).slice(0, LIMITS_EDICIO.liniesSubtitol);
  if (!linies.length) return errorResponse("No s'hi ha trobat cap subtítol", "VALIDATION_ERROR", 422);
  return NextResponse.json({ linies });
}
