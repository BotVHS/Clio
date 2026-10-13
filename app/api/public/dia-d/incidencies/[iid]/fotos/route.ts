/**
 * POST /api/public/dia-d/incidencies/[iid]/fotos — afegeix fotos a una incidència (multipart:
 * `fotos`, `sha256` repetit en el mateix ordre, `capturatAt`). Es desen xifrades i sense
 * metadades. Recordatori N-01: mai fotos d'electors, de la cabina o de paperetes d'electors.
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { json, metaReq, noTrobat } from "@/lib/diad";
import { autorAudit, requireActorDiaD } from "@/lib/diad-acces";
import { carregaElement } from "@/lib/diad-triatge";
import { desaFotos, llegeixFotos } from "@/lib/diad-camp";
import { ErrorFitxer } from "@/lib/diad-fitxers";
import type { FotosResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Params = { params: { iid: string } };

const MAX_FOTOS_INCIDENCIA = 20;

export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  if (!checkRateLimit(`diad-fotos:${a.personaId ?? a.userId}`, 30, 60_000).allowed) return errorResponse("Massa peticions", "RATE_LIMITED", 429);
  const element = await carregaElement(a, "INCIDENCIA", params.iid);
  if (!element) return noTrobat("Incidència");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return errorResponse("Formulari invàlid", "VALIDATION_ERROR", 400);
  }
  try {
    const fotos = await llegeixFotos(form);
    if (!fotos.length) return errorResponse("No s'ha rebut cap foto", "VALIDATION_ERROR", 400);
    const ja = await prisma.diaDFitxer.count({ where: { incidenciaId: element.id } });
    if (ja + fotos.length > MAX_FOTOS_INCIDENCIA) return errorResponse(`Màxim ${MAX_FOTOS_INCIDENCIA} fotos per incidència`, "LIMIT", 409);
    const capt = form.get("capturatAt");
    const capturatAt = typeof capt === "string" && !Number.isNaN(Date.parse(capt)) ? new Date(capt) : null;
    const sha = form.getAll("sha256").map((x) => (typeof x === "string" && /^[a-f0-9]{64}$/.test(x) ? x : undefined));
    const desats = await desaFotos(a.eleccioId, "incidencies", fotos, { incidenciaId: element.id }, { personaId: a.personaId, userId: a.personaId ? null : a.userId }, { capturatAt, tipusDocument: "ALTRES", sha256Client: sha });
    await audit({ ...autorAudit(a), action: "DIAD_INCIDENCIA_FOTO_UPLOAD", resource: "DiaDIncidencia", resourceId: element.id, details: { eleccioId: a.eleccioId, fotos: desats.length, hashos: desats.map((d) => d.sha256Original.slice(0, 16)).join(",") }, ...metaReq(req) });
    return json<FotosResposta>({ fitxers: desats }, { status: 201 });
  } catch (err) {
    if (err instanceof ErrorFitxer) return errorResponse(err.message, "FITXER_INVALID", err.status);
    throw err;
  }
}
