import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import type { ArxiuExternResponse, CrearRecursResponse, OrigenRecursInput } from "@/lib/altaveu/api";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import { posicionsCua } from "@/lib/altaveu/cua";
import { RECURS_INCLUDE, auditAltaveuParams, recursDetall } from "@/lib/altaveu/db";
import { crearRecurs, respostaErrorFont } from "@/lib/altaveu/fonts";
import { cercaArxiuExtern, fontsArxiuDisponibles, type FontArxiu } from "@/lib/altaveu/fonts/arxiu-extern";

export const dynamic = "force-dynamic";

/**
 * GET /api/altaveu/arxiu-extern?font=pexels|pixabay&q=&tipus=VIDEO|IMATGE&pagina=
 * (E5) Cerca a l'arxiu de Pexels o Pixabay. Sense `q`, només diu si n'hi ha
 * cap de disponible (claus PEXELS_API_KEY / PIXABAY_API_KEY).
 */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const sp = req.nextUrl.searchParams;
  const disponibles = fontsArxiuDisponibles();
  const q = (sp.get("q") ?? "").trim();
  const font = (sp.get("font") ?? disponibles[0] ?? "pexels") as FontArxiu;
  if (!q || !disponibles.length) return NextResponse.json({ resultats: [], disponible: disponibles.length > 0, seguent: null, fonts: disponibles } satisfies ArxiuExternResponse & { fonts: FontArxiu[] });
  if (!disponibles.includes(font)) return errorResponse("Aquest arxiu no està configurat", "NO_DISPONIBLE", 404);
  const rl = checkRateLimit(`altaveu-arxiu:${r.ctx.userId}`, 60, 60_000);
  if (!rl.allowed) return errorResponse("Massa cerques seguides: espera un moment", "RATE_LIMIT", 429);
  const tipus = sp.get("tipus") === "IMATGE" ? "IMATGE" : "VIDEO";
  try {
    const res = await cercaArxiuExtern(font, q, tipus, Number(sp.get("pagina") ?? "1") || 1);
    return NextResponse.json({ ...res, disponible: true, fonts: disponibles } satisfies ArxiuExternResponse & { fonts: FontArxiu[] });
  } catch (err) {
    const resp = respostaErrorFont(err);
    if (resp) return resp;
    throw err;
  }
}

const importaSchema = z.object({
  font: z.enum(["pexels", "pixabay"]),
  idExtern: z.string().regex(/^\d{1,15}$/),
  tipus: z.enum(["VIDEO", "IMATGE"]),
  projecteId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
  espaiSlug: z.string().regex(/^[a-z0-9-]{1,80}$/).optional(),
  nom: z.string().trim().max(200).optional(),
});

/** POST /api/altaveu/arxiu-extern — importa un element com a VideoRecurs (origen ARXIU_EXTERN, amb llicència i autoria). */
export async function POST(req: NextRequest) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const parsed = importaSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  try {
    const origen = { tipus: "ARXIU_EXTERN", font: d.font, idExtern: d.idExtern, tipusRecurs: d.tipus } as unknown as OrigenRecursInput;
    const { recurs, reutilitzat } = await crearRecurs(r.ctx, origen, { espaiSlug: d.espaiSlug, projecteId: d.projecteId, nom: d.nom });
    const row = await prisma.videoRecurs.findUniqueOrThrow({ where: { id: recurs.id }, include: RECURS_INCLUDE });
    if (!reutilitzat) {
      await audit(auditAltaveuParams(r.session, req, { action: "ALTAVEU_RECURS_CREATE", resource: "VideoRecurs", resourceId: recurs.id, espaiId: recurs.espaiMunicipalId, details: { origen: "ARXIU_EXTERN", origenRef: recurs.origenRef, projecteId: d.projecteId ?? null } }));
    }
    const body: CrearRecursResponse = { recurs: recursDetall(row, await posicionsCua(), { projecteId: d.projecteId }), ...(reutilitzat ? { reutilitzat: true } : {}) };
    return NextResponse.json(body, { status: reutilitzat ? 200 : 201 });
  } catch (err) {
    const resp = respostaErrorFont(err);
    if (resp) return resp;
    throw err;
  }
}
