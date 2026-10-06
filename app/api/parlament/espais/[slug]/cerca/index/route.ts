import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { cancellaSync, historialSync, llancaSync } from "@/lib/parlament-sync";
import { CLAU_FONT_INDEX, demanaReindexacioTotal, estadistiquesIndex, progresIndex } from "@/lib/parlament-cerca-index";
import { getEmbeddingProvider } from "@/lib/embeddings";
import { meiliDisponible } from "@/lib/parlament-cerca-meili";

type Params = { params: { slug: string } };

/**
 * GET /api/parlament/espais/[slug]/cerca/index — estat de l'índex de cerca:
 * progrés en curs, estadístiques (fragments, embeddings, pendents), proveïdor i
 * model d'embeddings, disponibilitat de Meilisearch i darreres execucions.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["configuracio.indexar", "configuracio.veure"]);
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const [stats, historial, meili] = await Promise.all([
    estadistiquesIndex(espaiId),
    historialSync(espaiId, { font: CLAU_FONT_INDEX, limit: 10, ambLog: true }),
    meiliDisponible(),
  ]);
  const { provider, model } = getEmbeddingProvider();
  return NextResponse.json({
    progres: progresIndex(espaiId),
    estadistiques: stats,
    proveidor: provider,
    model,
    meilisearch: meili,
    enCurs: historial.find((h) => h.estat === "EN_CURS") ?? null,
    historial,
  });
}

const postSchema = z.object({ totalment: z.boolean().optional() });

/** POST { totalment? } — «Generar embeddings» (incremental) o «Reindexar tot». */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "configuracio.indexar");
  if (!perm.ok) return perm.response;
  const parsed = postSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;
  if (parsed.data.totalment) demanaReindexacioTotal(espaiId);
  const r = await llancaSync(espaiId, CLAU_FONT_INDEX, { disparadaPer: perm.session.user.id });
  if (!r.ok) {
    const missatges = {
      EN_CURS: "L'índex ja s'està generant",
      SENSE_LEGISLATURA: "Configura la legislatura de l'espai abans d'indexar",
      ESPAI_NO_TROBAT: "Espai no trobat",
      FONT_DESCONEGUDA: "Font desconeguda",
    } as const;
    return NextResponse.json({ error: missatges[r.motiu], code: r.motiu, id: r.id ?? null }, { status: r.motiu === "EN_CURS" ? 409 : 400 });
  }
  r.promesa.catch(() => null);
  await auditParlament(perm, req, {
    action: "PARLAMENT_CERCA_INDEX_RUN", resource: "ParlamentSincronitzacio", resourceId: r.id,
    details: { totalment: !!parsed.data.totalment },
  });
  return NextResponse.json({ ok: true, id: r.id }, { status: 202 });
}

/** DELETE ?id= — cancel·la la generació en curs. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "configuracio.indexar");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const historial = await historialSync(espaiId, { font: CLAU_FONT_INDEX, limit: 5 });
  const id = req.nextUrl.searchParams.get("id");
  const e = historial.find((h) => h.estat === "EN_CURS" && (!id || h.id === id));
  if (!e) return errorResponse("No hi ha cap generació en curs", "CONFLICT", 409);
  const ok = cancellaSync(e.id);
  await auditParlament(perm, req, {
    action: "PARLAMENT_CERCA_INDEX_CANCEL", resource: "ParlamentSincronitzacio", resourceId: e.id,
    details: { enAquestProces: ok },
  });
  if (!ok) return errorResponse("La generació no corre en aquest servidor; es tancarà sola en superar el temps màxim", "CONFLICT", 409);
  return NextResponse.json({ ok: true });
}
