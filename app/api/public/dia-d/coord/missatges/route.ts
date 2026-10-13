/**
 * POST /api/public/dia-d/coord/missatges — un coordinador envia un avís als interventors del
 * seu àmbit (o d'un sub-àmbit). Mai fora del seu àmbit. Comunicació interna operativa.
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { coordMissatgeSchema } from "@/lib/diad-schemas";
import { cosInvalid, json, llegeixJson, metaReq } from "@/lib/diad";
import { autorAudit, requireActorDiaD } from "@/lib/diad-acces";
import { ambitContingut, refAmbit } from "@/lib/diad-core";
import { destinataris, missatgeDTO } from "@/lib/diad-missatges";
import { ubicacioDeAmbit } from "@/lib/diad-territori";
import type { MissatgeDifusio } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const r = await requireActorDiaD(req, { nomesCoordinadors: true });
  if (!r.ok) return r.response;
  const a = r.actor;
  if (!checkRateLimit(`diad-avis:${a.personaId ?? a.userId}`, 20, 60_000).allowed) return errorResponse("Massa peticions", "RATE_LIMITED", 429);
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = coordMissatgeSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  // Destí per defecte: el primer àmbit propi
  const propi = a.ambits[0];
  const destiNivell = d.destiNivell ?? propi?.nivell ?? "NACIONAL";
  const destiRef = d.destiNivell ? d.destiRef ?? null : propi ? refAmbit(propi) : null;
  if (!a.warroomEdit) {
    const colegi = destiNivell === "COLEGI" && destiRef ? await prisma.diaDColegi.findFirst({ where: { id: destiRef, eleccioId: a.eleccioId } }) : null;
    const desti = { nivell: destiNivell, vegueriaCodi: destiRef, comarcaCodi: destiRef, municipiIne: destiRef, colegiId: destiRef, ubicacio: ubicacioDeAmbit(destiNivell, destiRef, colegi) };
    if (!a.ambits.some((x) => ambitContingut(x, desti))) return errorResponse("Només pots enviar avisos dins del teu àmbit", "FORA_AMBIT", 403);
  }
  const m = await prisma.diaDMissatge.create({
    data: { eleccioId: a.eleccioId, tipus: d.tipus, text: d.text, destiNivell, destiRef, destiRol: d.destiRol ?? null, requereixConfirmacio: d.requereixConfirmacio ?? false, autorPersonaId: a.personaId, autorUserId: a.personaId ? null : a.userId },
  });
  const ids = await destinataris(a.eleccioId, m);
  await audit({ ...autorAudit(a), action: "DIAD_MISSATGE_DIFUSIO", resource: "DiaDMissatge", resourceId: m.id, details: { eleccioId: a.eleccioId, tipus: m.tipus, destiNivell, destinataris: ids.length, perCoordinador: true }, ...metaReq(req) });
  return json<MissatgeDifusio>(await missatgeDTO(m, ids.length), { status: 201 });
}
