import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { cercaParlament } from "@/lib/parlament-cerca-server";
import { MODES_CERCA, esTipusChunk, type ModeCerca } from "@/lib/parlament-cerca-core";

type Params = { params: { slug: string } };

const data = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const codi = (v: string | null) => (v && /^[\w./-]{1,40}$/.test(v) ? v : null);
const llista = (v: string | null) => (v ? v.split(",").map((x) => x.trim()).filter((x) => /^[\w./-]{1,40}$/.test(x)).slice(0, 30) : []);

/**
 * GET /api/parlament/espais/[slug]/cerca?q=&mode=hibrid|semantic|text&tipus=A,B&legislatura=&grup=&diputat=
 *   &organ=A,B&tipologia=A,B&desde=YYYY-MM-DD&fins=YYYY-MM-DD&nomes=propies|seguides&oficial=1&limit=&offset=
 *
 * La transcripció oficial del Parlament (torns i documents DSPC/transcripció)
 * queda fora per defecte: la cerca fa servir la transcripció pròpia (WhisperX /
 * Qwen). `oficial=1` la torna a incloure.
 *
 * Cerca híbrida (text + semàntica) sobre tot el contingut indexat de l'espai.
 * Guard: cerca.veure; a més, els resultats es restringeixen a les àrees que el
 * membre pot veure (iniciatives, plens, comissions, composició) i als seus
 * àmbits d'òrgan i tipologia (dins del motor, lib/parlament-cerca-server.ts).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "cerca.veure");
  if (!perm.ok) return perm.response;
  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").slice(0, 500);
  const modeRaw = sp.get("mode") ?? "hibrid";
  if (!(MODES_CERCA as readonly string[]).includes(modeRaw)) return errorResponse("Mode de cerca invàlid", "VALIDATION_ERROR", 400);
  const nomesRaw = sp.get("nomes");
  const nomes = nomesRaw === "propies" || nomesRaw === "seguides" ? nomesRaw : null;
  const tipus = llista(sp.get("tipus")).filter(esTipusChunk);
  const r = await cercaParlament(perm.access, {
    q,
    mode: modeRaw as ModeCerca,
    nomes,
    limit: parseInt(sp.get("limit") ?? "30", 10) || 30,
    offset: parseInt(sp.get("offset") ?? "0", 10) || 0,
    filtres: {
      tipus,
      legislatura: codi(sp.get("legislatura")),
      grupCodi: codi(sp.get("grup")),
      diputatCodi: codi(sp.get("diputat")),
      organs: llista(sp.get("organ")),
      tipologies: llista(sp.get("tipologia")),
      desde: data(sp.get("desde")),
      fins: data(sp.get("fins")),
      inclouOficial: sp.get("oficial") === "1",
    },
  });
  return NextResponse.json(r);
}
