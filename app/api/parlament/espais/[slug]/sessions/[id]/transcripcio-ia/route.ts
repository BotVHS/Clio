import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { potParlament, potSobreOrgan, requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { cancella, corregeixParlant, corregeixSegments, encuaSessio, estatSessio } from "@/lib/parlament-transcripcio-ia";
import { aplicaRevisio, cancellaRevisio, descartaProposta, encuaRevisio, motiuSenseQwen, previsualitzacio, restauraVersio } from "@/lib/parlament-transcripcio-revisio";

type Params = { params: { slug: string; id: string } };

/**
 * Transcripció pròpia amb IA (WhisperX a RunPod) dels vídeos d'una sessió
 * (lib/parlament-transcripcio-ia.ts) i revisió amb Qwen (lib/parlament-transcripcio-revisio.ts).
 *
 *   GET   → estat per vídeo (transcripció, revisió, versions), parlants atribuïts i persones per corregir-los
 *         ?previsualitza=<transcripcioId> → proposta de Qwen amb el diff (PrevisualitzacioDTO)
 *   POST  { accio: "transcriu", forca? } | { accio: "cancella", transcripcioId }
 *         (sincronitzacio.executar o configuracio.transcripcio_ia)
 *   POST  { accio: "revisa", transcripcioId?, auto? }              «Corregir i identificar parlants amb Qwen»
 *         { accio: "aplica", transcripcioId, canvis?, parlants? } aplica la proposta (versió nova)
 *         { accio: "descarta" | "cancella-revisio", transcripcioId }
 *         { accio: "versio", transcripcioId, versio }             fa vigent una versió (0 = crua de WhisperX)
 *         (configuracio.transcripcio_ia, o plens/comissions.anotar sobre l'òrgan)
 *   PATCH { transcripcioId, speaker, codi?: string | null, nom?: string | null }   (plens/comissions.anotar)
 *         codi i nom buits = treu la correcció manual del parlant
 */
async function sessio(espaiId: string, id: string) {
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return null;
  return prisma.parlamentSessio.findFirst({ where: { id, espaiId }, select: { id: true, organCodi: true } });
}

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["plens.veure", "comissions.veure"]);
  if (!perm.ok) return perm.response;
  const s = await sessio(perm.access.espai.id, params.id);
  if (!s) return errorResponse("Sessió no trobada", "NOT_FOUND", 404);
  if (!potSobreOrgan(perm.access, [s.organCodi === "46" ? "plens.veure" : "comissions.veure"], [s.organCodi])) return errorResponse("Sense permís", "FORBIDDEN", 403);
  const prev = req.nextUrl.searchParams.get("previsualitza");
  if (prev) {
    const t = await transcripcioDe(perm.access.espai.id, s.id, prev);
    if (!t) return errorResponse("Transcripció no trobada", "NOT_FOUND", 404);
    const p = await previsualitzacio(t.id);
    if (!p) return errorResponse("No hi ha cap proposta de Qwen per revisar", "NOT_FOUND", 404);
    return NextResponse.json(p);
  }
  const estat = await estatSessio(perm.access.espai.id, s.id);
  return NextResponse.json({ ...estat, qwen: { disponible: !motiuSenseQwen(), motiu: motiuSenseQwen() } });
}

async function transcripcioDe(espaiId: string, sessioId: string, id: string) {
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return null;
  return prisma.parlamentTranscripcioIa.findFirst({ where: { id, espaiId, video: { sessioId } }, select: { id: true, estat: true } });
}

const tid = z.string().min(10).max(40);
const postSchema = z.discriminatedUnion("accio", [
  z.object({ accio: z.literal("transcriu"), forca: z.boolean().optional() }),
  z.object({ accio: z.literal("cancella"), transcripcioId: tid }),
  z.object({ accio: z.literal("revisa"), transcripcioId: tid.optional(), auto: z.boolean().optional() }),
  z.object({ accio: z.literal("aplica"), transcripcioId: tid, canvis: z.array(z.number().int().min(0)).max(200_000).nullable().optional(), parlants: z.array(z.string().max(40)).max(200).nullable().optional() }),
  z.object({ accio: z.literal("descarta"), transcripcioId: tid }),
  z.object({ accio: z.literal("cancella-revisio"), transcripcioId: tid }),
  z.object({ accio: z.literal("versio"), transcripcioId: tid, versio: z.number().int().min(0).max(10_000) }),
]);

const ACCIONS_REVISIO = new Set(["revisa", "aplica", "descarta", "cancella-revisio", "versio"]);

export async function POST(req: NextRequest, { params }: Params) {
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  const revisio = parsed.success && ACCIONS_REVISIO.has(parsed.data.accio);
  const perm = await requireParlamentApi(
    params.slug,
    revisio ? ["configuracio.transcripcio_ia", "plens.anotar", "comissions.anotar"] : ["sincronitzacio.executar", "configuracio.transcripcio_ia"]
  );
  if (!perm.ok) return perm.response;
  const s = await sessio(perm.access.espai.id, params.id);
  if (!s) return errorResponse("Sessió no trobada", "NOT_FOUND", 404);
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  if (revisio && !potParlament(perm.access, "configuracio.transcripcio_ia") && !potSobreOrgan(perm.access, [s.organCodi === "46" ? "plens.anotar" : "comissions.anotar"], [s.organCodi])) {
    return errorResponse("Sense permís", "FORBIDDEN", 403);
  }
  const d = parsed.data;
  if (d.accio === "revisa") {
    const motiu = motiuSenseQwen();
    if (motiu) return errorResponse(motiu, "VALIDATION_ERROR", 409);
    const ids = d.transcripcioId
      ? [d.transcripcioId]
      : (await prisma.parlamentTranscripcioIa.findMany({ where: { espaiId: perm.access.espai.id, video: { sessioId: s.id }, estat: "COMPLETAT" }, select: { id: true } })).map((x) => x.id);
    let encuats = 0;
    for (const id of ids) {
      const t = await transcripcioDe(perm.access.espai.id, s.id, id);
      if (t && (await encuaRevisio(t.id, { auto: !!d.auto, disparadaPer: perm.session.user.id }))) encuats++;
    }
    await auditParlament(perm, req, { action: "PARLAMENT_TRANSCRIPCIO_IA_REVISIO", resource: "ParlamentSessio", resourceId: s.id, details: { encuats, auto: !!d.auto } });
    if (!encuats) return NextResponse.json({ error: "Cap transcripció completada per revisar", encuats: 0 }, { status: 409 });
    return NextResponse.json({ ok: true, encuats }, { status: 202 });
  }
  if (d.accio === "aplica" || d.accio === "descarta" || d.accio === "cancella-revisio" || d.accio === "versio") {
    const t = await transcripcioDe(perm.access.espai.id, s.id, d.transcripcioId);
    if (!t) return errorResponse("Transcripció no trobada", "NOT_FOUND", 404);
    if (d.accio === "cancella-revisio") {
      if (!(await cancellaRevisio(t.id))) return errorResponse("No hi ha cap revisió en curs", "VALIDATION_ERROR", 409);
      return NextResponse.json({ ok: true });
    }
    if (d.accio === "versio") {
      if (!(await restauraVersio(t.id, d.versio))) return errorResponse("Versió no trobada", "NOT_FOUND", 404);
      await auditParlament(perm, req, { action: "PARLAMENT_TRANSCRIPCIO_IA_VERSIO", resource: "ParlamentTranscripcioIa", resourceId: t.id, details: { versio: d.versio } });
      return NextResponse.json({ ok: true });
    }
    if (d.accio === "descarta") {
      if (!(await descartaProposta(t.id))) return errorResponse("No hi ha cap proposta per descartar", "VALIDATION_ERROR", 409);
      await auditParlament(perm, req, { action: "PARLAMENT_TRANSCRIPCIO_IA_REVISIO_APLICA", resource: "ParlamentTranscripcioIa", resourceId: t.id, details: { descartada: true } });
      return NextResponse.json({ ok: true });
    }
    const r = await aplicaRevisio(t.id, { per: perm.session.user.id, canvis: d.canvis ?? null, parlants: d.parlants ?? null, motiu: "Revisió amb Qwen aplicada a mà" });
    if (!r) return errorResponse("No hi ha cap proposta per aplicar", "VALIDATION_ERROR", 409);
    await auditParlament(perm, req, {
      action: "PARLAMENT_TRANSCRIPCIO_IA_REVISIO_APLICA", resource: "ParlamentTranscripcioIa", resourceId: t.id,
      details: { versio: r.versio, canvis: d.canvis?.length ?? "tots", parlants: d.parlants?.length ?? "tots" },
    });
    return NextResponse.json({ ok: true, ...r });
  }
  if (d.accio === "cancella") {
    const { transcripcioId } = d;
    const t = await prisma.parlamentTranscripcioIa.findFirst({ where: { id: transcripcioId, espaiId: perm.access.espai.id, video: { sessioId: s.id } }, select: { id: true } });
    if (!t || !(await cancella(t.id))) return errorResponse("No es pot cancel·lar", "VALIDATION_ERROR", 409);
    // Cancel·lada a mà: una campanya no la tornarà a agafar
    await prisma.parlamentTranscripcioIa.update({ where: { id: t.id }, data: { origen: "MANUAL" } }).catch(() => null);
    return NextResponse.json({ ok: true });
  }
  const r = await encuaSessio(perm.access.espai.id, s.id, { disparadaPer: perm.session.user.id, forca: d.forca });
  await auditParlament(perm, req, {
    action: "PARLAMENT_TRANSCRIPCIO_IA_RUN", resource: "ParlamentSessio", resourceId: s.id,
    details: { font: "transcripcio-ia", encuats: r.encuats, forca: !!d.forca },
  });
  if (!r.encuats) return NextResponse.json({ error: r.motiu ?? "No s'ha encuat res", encuats: 0 }, { status: 409 });
  return NextResponse.json({ ok: true, encuats: r.encuats }, { status: 202 });
}

const patchSchema = z
  .object({
    transcripcioId: z.string().min(10).max(40),
    /** Tota una veu de la diarització */
    speaker: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/).optional(),
    /** O només uns segments (una intervenció del visor) */
    segments: z.array(z.number().int().min(0).max(1_000_000)).min(1).max(5000).optional(),
    codi: z.string().max(20).nullable().optional(),
    nom: z.string().max(200).nullable().optional(),
    /** Segments: marca'ls com a «sense identificar» (en lloc de treure la correcció) */
    senseIdentificar: z.boolean().optional(),
  })
  .refine((d) => !!d.speaker !== !!d.segments, "Indica `speaker` o `segments`");

export async function PATCH(req: NextRequest, { params }: Params) {
  // Com la revisió amb Qwen: qui anota l'òrgan o qui gestiona la transcripció amb IA
  const perm = await requireParlamentApi(params.slug, ["configuracio.transcripcio_ia", "plens.anotar", "comissions.anotar"]);
  if (!perm.ok) return perm.response;
  const s = await sessio(perm.access.espai.id, params.id);
  if (!s) return errorResponse("Sessió no trobada", "NOT_FOUND", 404);
  if (!potParlament(perm.access, "configuracio.transcripcio_ia") && !potSobreOrgan(perm.access, [s.organCodi === "46" ? "plens.anotar" : "comissions.anotar"], [s.organCodi])) {
    return errorResponse("Sense permís", "FORBIDDEN", 403);
  }
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const { transcripcioId, speaker, segments, codi, nom, senseIdentificar } = parsed.data;
  const t = await prisma.parlamentTranscripcioIa.findFirst({ where: { id: transcripcioId, espaiId: perm.access.espai.id, video: { sessioId: s.id } }, select: { id: true } });
  if (!t) return errorResponse("Transcripció no trobada", "NOT_FOUND", 404);
  let valor: { codi: string | null; nom: string | null } | null = null;
  if (codi || nom?.trim()) {
    const d = codi ? await prisma.parlamentDiputat.findFirst({ where: { espaiId: perm.access.espai.id, codi }, select: { codi: true, nomComplet: true } }) : null;
    if (codi && !d) return errorResponse("Diputat desconegut", "VALIDATION_ERROR", 400);
    valor = { codi: d?.codi ?? null, nom: d?.nomComplet ?? nom!.trim() };
  }
  if (segments) {
    await corregeixSegments(t.id, segments, valor ?? (senseIdentificar ? { codi: null, nom: null } : null));
  } else {
    await corregeixParlant(t.id, speaker!, valor);
  }
  await auditParlament(perm, req, {
    action: "PARLAMENT_TRANSCRIPCIO_IA_PARLANT", resource: "ParlamentTranscripcioIa", resourceId: t.id,
    details: { ...(segments ? { segments: segments.length } : { speaker }), codi: valor?.codi ?? null, nom: valor?.nom ?? null, senseIdentificar: !!senseIdentificar },
  });
  return NextResponse.json({ ok: true });
}
