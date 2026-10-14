/**
 * GET   /api/dia-d/eleccions/[id] — detall, calendari legal i comptadors (diad VIEW)
 * PATCH /api/dia-d/eleccions/[id] — configuració i estat (diad.configuracio EDIT)
 */
import { NextRequest } from "next/server";
import type { DiaDEstatEleccio, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { eleccioEditaSchema } from "@/lib/diad-schemas";
import { carregaEleccio, cosInvalid, eleccioDetall, enDirecte, json, llegeixJson, metaReq, noTrobat, purgaPerDefecte } from "@/lib/diad";
import { reactivaEscalats } from "@/lib/diad-escalat";
import type { EleccioDetall } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

const TRANSICIONS: Record<DiaDEstatEleccio, DiaDEstatEleccio[]> = {
  PREPARACIO: ["ACTIVA", "ARXIVADA"],
  ACTIVA: ["PREPARACIO", "ESCRUTINI", "TANCADA"],
  ESCRUTINI: ["ACTIVA", "TANCADA"],
  TANCADA: ["ESCRUTINI", "ARXIVADA"],
  ARXIVADA: [],
};

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad", "VIEW");
  if (!perm.ok) return perm.response;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  return json<EleccioDetall>(await eleccioDetall(e));
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.configuracio", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = eleccioEditaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  if (d.estat && d.estat !== e.estat && !TRANSICIONS[e.estat].includes(d.estat)) {
    return errorResponse(`No es pot passar de ${e.estat} a ${d.estat}`, "TRANSICIO_INVALIDA", 409);
  }
  if (e.estat === "ARXIVADA") return errorResponse("L'elecció està arxivada", "ARXIVADA", 409);
  const data: Prisma.DiaDEleccioUpdateInput = {};
  if (d.nom !== undefined) data.nom = d.nom;
  if (d.tipus !== undefined) data.tipus = d.tipus;
  if (d.data !== undefined) data.data = new Date(`${d.data}T00:00:00Z`);
  if (d.ambitDescripcio !== undefined) data.ambitDescripcio = d.ambitDescripcio;
  if (d.horaObertura !== undefined) data.horaObertura = d.horaObertura;
  if (d.horaTancament !== undefined) data.horaTancament = d.horaTancament;
  if (d.horesAvanc !== undefined) data.horesAvanc = d.horesAvanc;
  if (d.configEscalat !== undefined) data.configEscalat = d.configEscalat as Prisma.InputJsonValue;
  if (d.configAlertes !== undefined) data.configAlertes = d.configAlertes as Prisma.InputJsonValue;
  if (d.configMunicipis !== undefined) data.configMunicipis = d.configMunicipis as Prisma.InputJsonValue;
  if (d.iaPermetExterna !== undefined) data.iaPermetExterna = d.iaPermetExterna;
  if (d.purgaDadesAt !== undefined) data.purgaDadesAt = d.purgaDadesAt ? new Date(`${d.purgaDadesAt}T00:00:00Z`) : null;
  else if (d.data !== undefined && e.purgaDadesAt && !e.dadesPurgadesAt) {
    // Si l'elecció es trasllada, la purga per defecte (o una que quedaria abans de la nova data)
    // es recalcula: si no, es podrien esborrar els interventors abans del dia de l'elecció
    const nova = new Date(`${d.data}T00:00:00Z`);
    if (e.purgaDadesAt.getTime() === purgaPerDefecte(e.data).getTime() || e.purgaDadesAt.getTime() <= nova.getTime()) data.purgaDadesAt = purgaPerDefecte(nova);
  }
  if (d.estat !== undefined) data.estat = d.estat;
  const actualitzada = await prisma.diaDEleccio.update({ where: { id: e.id }, data });
  const meta = metaReq(req);
  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "DIAD_ELECCIO_UPDATE",
    resource: "DiaDEleccio",
    resourceId: e.id,
    details: { camps: Object.keys(d) },
    ...meta,
  });
  // En entrar en directe es reprèn l'escalada dels elements oberts que el cron havia deixat en
  // pausa fora del directe (escalaAt = null); si no, no s'escalarien mai
  if (enDirecte(actualitzada) && !enDirecte(e)) await reactivaEscalats(actualitzada);
  if (d.estat && d.estat !== e.estat) {
    await audit({ userId: user.id, userEmail: user.email, action: "DIAD_ELECCIO_ESTAT_CHANGE", resource: "DiaDEleccio", resourceId: e.id, details: { de: e.estat, a: d.estat }, severity: "WARN", ...meta });
  }
  if (d.iaPermetExterna !== undefined && d.iaPermetExterna !== e.iaPermetExterna) {
    await audit({ userId: user.id, userEmail: user.email, action: "DIAD_ELECCIO_IA_EXTERNA_CHANGE", resource: "DiaDEleccio", resourceId: e.id, details: { iaPermetExterna: d.iaPermetExterna }, severity: "WARN", ...meta });
  }
  return json<EleccioDetall>(await eleccioDetall(actualitzada));
}
