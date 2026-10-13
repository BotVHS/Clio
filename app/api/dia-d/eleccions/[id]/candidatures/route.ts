/**
 * GET  /api/dia-d/eleccions/[id]/candidatures — candidatures (?municipiIne= filtra les aplicables)
 * POST /api/dia-d/eleccions/[id]/candidatures — nova candidatura (diad.configuracio EDIT)
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { candidaturaSchema } from "@/lib/diad-schemas";
import { candidaturaDTO, candidaturesDeMesa, carregaEleccio, cosInvalid, esUnic, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import type { Candidatura } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad", "VIEW");
  if (!perm.ok) return perm.response;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const totes = await prisma.diaDCandidatura.findMany({ where: { eleccioId: e.id }, orderBy: [{ ordre: "asc" }, { sigles: "asc" }] });
  const ine = req.nextUrl.searchParams.get("municipiIne");
  const llista = ine ? candidaturesDeMesa(totes, ine) : totes;
  return json<{ items: Candidatura[] }>({ items: llista.map(candidaturaDTO) });
}

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.configuracio", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = candidaturaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  try {
    const c = await prisma.diaDCandidatura.create({
      data: {
        eleccioId: e.id,
        sigles: d.sigles,
        nom: d.nom,
        color: d.color ?? null,
        propia: d.propia ?? false,
        ambitIne: d.ambitIne ?? "",
        circumscripcio: d.circumscripcio ?? null,
        ordre: d.ordre ?? 0,
        sinonims: d.sinonims ?? [],
      },
    });
    await audit({ userId: user.id, userEmail: user.email, action: "DIAD_CANDIDATURA_CREATE", resource: "DiaDCandidatura", resourceId: c.id, details: { eleccioId: e.id, sigles: c.sigles, propia: c.propia }, ...metaReq(req) });
    return json<Candidatura>(candidaturaDTO(c), { status: 201 });
  } catch (err) {
    if (esUnic(err)) return errorResponse("Ja hi ha una candidatura amb aquestes sigles en aquest àmbit", "DUPLICAT", 409);
    throw err;
  }
}
