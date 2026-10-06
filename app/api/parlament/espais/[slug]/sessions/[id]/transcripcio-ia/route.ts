import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { potSobreOrgan, requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { cancella, corregeixParlant, encuaSessio, estatSessio } from "@/lib/parlament-transcripcio-ia";

type Params = { params: { slug: string; id: string } };

/**
 * Transcripció amb IA (WhisperX a RunPod) dels vídeos d'una sessió que el
 * Canal Parlament no ha partit en intervencions (lib/parlament-transcripcio-ia.ts).
 *
 *   GET   → estat per vídeo, parlants atribuïts i persones per corregir-los
 *   POST  { accio: "transcriu", forca? } | { accio: "cancella", transcripcioId }  (sincronitzacio.executar)
 *   PATCH { transcripcioId, speaker, codi?: string | null, nom?: string | null }   (plens/comissions.anotar)
 *         codi i nom buits = treu la correcció manual del parlant
 */
async function sessio(espaiId: string, id: string) {
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return null;
  return prisma.parlamentSessio.findFirst({ where: { id, espaiId }, select: { id: true, organCodi: true } });
}

export async function GET(_req: Request, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["plens.veure", "comissions.veure"]);
  if (!perm.ok) return perm.response;
  const s = await sessio(perm.access.espai.id, params.id);
  if (!s) return errorResponse("Sessió no trobada", "NOT_FOUND", 404);
  if (!potSobreOrgan(perm.access, [s.organCodi === "46" ? "plens.veure" : "comissions.veure"], [s.organCodi])) return errorResponse("Sense permís", "FORBIDDEN", 403);
  return NextResponse.json(await estatSessio(perm.access.espai.id, s.id));
}

const postSchema = z.discriminatedUnion("accio", [
  z.object({ accio: z.literal("transcriu"), forca: z.boolean().optional() }),
  z.object({ accio: z.literal("cancella"), transcripcioId: z.string().min(10).max(40) }),
]);

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "sincronitzacio.executar");
  if (!perm.ok) return perm.response;
  const s = await sessio(perm.access.espai.id, params.id);
  if (!s) return errorResponse("Sessió no trobada", "NOT_FOUND", 404);
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  if (parsed.data.accio === "cancella") {
    const { transcripcioId } = parsed.data;
    const t = await prisma.parlamentTranscripcioIa.findFirst({ where: { id: transcripcioId, espaiId: perm.access.espai.id, video: { sessioId: s.id } }, select: { id: true } });
    if (!t || !(await cancella(t.id))) return errorResponse("No es pot cancel·lar", "VALIDATION_ERROR", 409);
    return NextResponse.json({ ok: true });
  }
  const r = await encuaSessio(perm.access.espai.id, s.id, { disparadaPer: perm.session.user.id, forca: parsed.data.forca });
  await auditParlament(perm, req, {
    action: "PARLAMENT_TRANSCRIPCIO_IA_RUN", resource: "ParlamentSessio", resourceId: s.id,
    details: { font: "transcripcio-ia", encuats: r.encuats, forca: !!parsed.data.forca },
  });
  if (!r.encuats) return NextResponse.json({ error: r.motiu ?? "No s'ha encuat res", encuats: 0 }, { status: 409 });
  return NextResponse.json({ ok: true, encuats: r.encuats }, { status: 202 });
}

const patchSchema = z.object({
  transcripcioId: z.string().min(10).max(40),
  speaker: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  codi: z.string().max(20).nullable().optional(),
  nom: z.string().max(200).nullable().optional(),
});

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["plens.anotar", "comissions.anotar"]);
  if (!perm.ok) return perm.response;
  const s = await sessio(perm.access.espai.id, params.id);
  if (!s) return errorResponse("Sessió no trobada", "NOT_FOUND", 404);
  if (!potSobreOrgan(perm.access, [s.organCodi === "46" ? "plens.anotar" : "comissions.anotar"], [s.organCodi])) return errorResponse("Sense permís", "FORBIDDEN", 403);
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const { transcripcioId, speaker, codi, nom } = parsed.data;
  const t = await prisma.parlamentTranscripcioIa.findFirst({ where: { id: transcripcioId, espaiId: perm.access.espai.id, video: { sessioId: s.id } }, select: { id: true } });
  if (!t) return errorResponse("Transcripció no trobada", "NOT_FOUND", 404);
  let valor: { codi: string | null; nom: string | null } | null = null;
  if (codi || nom?.trim()) {
    const d = codi ? await prisma.parlamentDiputat.findFirst({ where: { espaiId: perm.access.espai.id, codi }, select: { codi: true, nomComplet: true } }) : null;
    if (codi && !d) return errorResponse("Diputat desconegut", "VALIDATION_ERROR", 400);
    valor = { codi: d?.codi ?? null, nom: d?.nomComplet ?? nom!.trim() };
  }
  await corregeixParlant(t.id, speaker, valor);
  await auditParlament(perm, req, { action: "PARLAMENT_TRANSCRIPCIO_IA_PARLANT", resource: "ParlamentTranscripcioIa", resourceId: t.id, details: { speaker, codi: valor?.codi ?? null, nom: valor?.nom ?? null } });
  return NextResponse.json({ ok: true });
}
