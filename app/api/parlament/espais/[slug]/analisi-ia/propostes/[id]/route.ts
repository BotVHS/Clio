import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { AnalisiError, acceptarProposta, detallProposta, editarProposta, rebutjarProposta } from "@/lib/parlament-plens-ia-server";
import { potAnalitzarProposta, potVeureProposta } from "@/lib/parlament-plens-ia-access";

type Params = { params: { slug: string; id: string } };

/**
 * Una proposta d'anàlisi IA.
 *   GET   → PropostaDetall (plens/comissions.veure sobre la sessió)
 *   POST  { accio: "acceptar" } | { accio: "rebutjar", motiu? }   (plens/comissions.analitzar sobre la sessió)
 *   PATCH { contingut }  edita una proposta PENDENT (es torna a validar)
 */
async function proposta(espaiId: string, id: string) {
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return null;
  return prisma.parlamentAnalisiProposta.findFirst({ where: { id, espaiId }, select: { id: true, fase: true, estat: true, sessioId: true, sessio: { select: { organCodi: true } } } });
}

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["plens.veure", "comissions.veure"]);
  if (!perm.ok) return perm.response;
  const p = await proposta(perm.access.espai.id, params.id);
  if (!p || !potVeureProposta(perm.access, p.fase, p.sessio?.organCodi ?? null)) return errorResponse("Proposta no trobada", "NOT_FOUND", 404);
  const d = await detallProposta(perm.access.espai.id, p.id);
  if (!d) return errorResponse("Proposta no trobada", "NOT_FOUND", 404);
  return NextResponse.json({ ...d, potRevisar: potAnalitzarProposta(perm.access, p.fase, p.sessio?.organCodi ?? null) });
}

const postSchema = z.discriminatedUnion("accio", [
  z.object({ accio: z.literal("acceptar") }),
  z.object({ accio: z.literal("rebutjar"), motiu: z.string().max(2000).optional() }),
]);

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["plens.analitzar", "comissions.analitzar"]);
  if (!perm.ok) return perm.response;
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const p = await proposta(perm.access.espai.id, params.id);
  if (!p) return errorResponse("Proposta no trobada", "NOT_FOUND", 404);
  if (!potAnalitzarProposta(perm.access, p.fase, p.sessio?.organCodi ?? null)) return errorResponse("No tens permís per revisar aquesta proposta", "FORBIDDEN", 403);
  try {
    if (parsed.data.accio === "acceptar") {
      const r = await acceptarProposta(perm.access.espai.id, p.id, perm.session.user.id);
      await auditParlament(perm, req, { action: "PARLAMENT_ANALISI_IA_ACCEPT", resource: "ParlamentAnalisiProposta", resourceId: p.id, details: { fase: r.fase, sessioId: r.sessioId, compromisosNous: r.compromisosNous } });
      // L'índex de cerca recull l'anàlisi acceptada a la propera indexació incremental
      return NextResponse.json({ ok: true, ...r });
    }
    await rebutjarProposta(perm.access.espai.id, p.id, perm.session.user.id, parsed.data.motiu ?? "");
    await auditParlament(perm, req, { action: "PARLAMENT_ANALISI_IA_REJECT", resource: "ParlamentAnalisiProposta", resourceId: p.id, details: { fase: p.fase, sessioId: p.sessioId, ambMotiu: !!parsed.data.motiu } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof AnalisiError) return errorResponse(e.message, "VALIDATION_ERROR", e.status);
    throw e;
  }
}

const patchSchema = z.object({ contingut: z.union([z.record(z.string(), z.unknown()), z.string().max(2_000_000)]) });

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["plens.analitzar", "comissions.analitzar"]);
  if (!perm.ok) return perm.response;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const p = await proposta(perm.access.espai.id, params.id);
  if (!p) return errorResponse("Proposta no trobada", "NOT_FOUND", 404);
  if (!potAnalitzarProposta(perm.access, p.fase, p.sessio?.organCodi ?? null)) return errorResponse("No tens permís per editar aquesta proposta", "FORBIDDEN", 403);
  try {
    const r = await editarProposta(perm.access.espai.id, p.id, parsed.data.contingut);
    await auditParlament(perm, req, { action: "PARLAMENT_ANALISI_IA_EDIT", resource: "ParlamentAnalisiProposta", resourceId: p.id, details: { fase: p.fase, avisos: r.avisos.length } });
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof AnalisiError) return errorResponse(e.message, "VALIDATION_ERROR", e.status);
    throw e;
  }
}
