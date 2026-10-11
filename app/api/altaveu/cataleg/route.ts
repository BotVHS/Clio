import { NextResponse } from "next/server";
import { FONTS, PLANTILLES_SUBTITOLS, PLANTILLA_SUBTITOLS_LIST } from "@/lib/altaveu/base";
import { ADHESIUS, ANIMACIONS, DISPOSICIONS, EFECTES, LUTS, PRESETS_EXPORT, SONS, TRANSICIONS } from "@/lib/altaveu/cataleg";
import type { CatalegResponse } from "@/lib/altaveu/api";
import { requireAltaveuApi } from "@/lib/altaveu/acces";

export const dynamic = "force-dynamic";

/** GET /api/altaveu/cataleg — dades del catàleg (lib/altaveu/cataleg.ts) per a la UI de l'editor. */
export async function GET() {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const body: CatalegResponse = {
    efectes: Object.values(EFECTES).map((e) => {
      const copia = { ...e };
      delete copia.cssReserva;
      return copia;
    }),
    transicions: Object.values(TRANSICIONS),
    animacions: Object.values(ANIMACIONS),
    presets: Object.values(PRESETS_EXPORT),
    disposicions: Object.values(DISPOSICIONS).map(({ id, nom, formats, ranures, opcions, mode }) => ({ id, nom, formats, ranures, opcions, mode })),
    luts: Object.values(LUTS).map((l) => ({ id: l.id, nom: l.nom, url: l.fitxer, miniatura: l.miniatura })),
    adhesius: ADHESIUS,
    sons: SONS,
    fonts: Object.values(FONTS),
    plantillesSubtitols: PLANTILLA_SUBTITOLS_LIST.map((id) => PLANTILLES_SUBTITOLS[id]),
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "private, max-age=300" } });
}
