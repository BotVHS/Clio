import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { redactaAlerta } from "@/lib/diputacions/ia-analisi";

type Ref = { tipus: string; id: string };

/** GET — alerta amb els registres implicats resolts (deep links). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  const a = await prisma.institucioAlerta.findUnique({ where: { id }, include: { diputacio: { select: { slug: true, nom: true, colorPrimari: true } } } });
  if (!a) return errorResponse("Alerta no trobada", "NOT_FOUND", 404);
  const refs = (Array.isArray(a.refs) ? (a.refs as unknown as Ref[]) : []).slice(0, 60);
  const ids = (t: string) => refs.filter((r) => r.tipus === t).map((r) => r.id);
  const [licitacions, subvencions, convenis, retribucions, actes] = await Promise.all([
    prisma.diputacioLicitacio.findMany({ where: { id: { in: ids("licitacio") } }, select: { id: true, objecte: true, adjudicatari: true, importAdjudicacio: true, importSenseIva: true, dataAdjudicacio: true, procediment: true, estat: true, url: true, expedient: true, font: true, ofertesRebudes: true } }),
    prisma.diputacioSubvencio.findMany({ where: { id: { in: ids("subvencio") } }, select: { id: true, convocatoria: true, beneficiari: true, import: true, dataConcessio: true, basesUrl: true } }),
    prisma.diputacioConveni.findMany({ where: { id: { in: ids("conveni") } }, select: { id: true, titol: true, aportacio: true, dataSignatura: true, pdfUrl: true } }),
    prisma.diputacioRetribucio.findMany({ where: { id: { in: ids("retribucio") } }, select: { id: true, nom: true, any: true, carrec: true, importAnualBrut: true } }),
    prisma.diputacioActa.findMany({ where: { id: { in: ids("acta") } }, select: { id: true, titol: true, data: true, organ: true, pdfUrl: true } }),
  ]);
  return NextResponse.json({ ...a, registres: { licitacions, subvencions, convenis, retribucions, actes } });
}

/** PATCH — canvia l'estat (NOVA | DESTACADA | REVISADA | DESCARTADA). */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("institucions.alertes", "EDIT");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const estat = (body as { estat?: unknown }).estat;
  if (typeof estat !== "string" || !["NOVA", "DESTACADA", "REVISADA", "DESCARTADA"].includes(estat)) return errorResponse("Estat invàlid", "VALIDATION_ERROR", 400);
  const a = await prisma.institucioAlerta.update({ where: { id }, data: { estat, revisatPerId: perm.session.user.id } }).catch(() => null);
  if (!a) return errorResponse("Alerta no trobada", "NOT_FOUND", 404);
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email, action: "INSTITUCIONS_ALERTA_UPDATE", resource: "InstitucioAlerta", resourceId: id,
    details: { estat, regla: a.regla }, ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(a);
}

/** POST — (re)genera la redacció IA de l'alerta. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("institucions.alertes", "EDIT");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  try {
    const text = await redactaAlerta(id);
    if (!text) return errorResponse("No s'ha pogut generar la redacció", "INTERNAL_ERROR", 500);
    await audit({
      userId: perm.session.user.id, userEmail: perm.session.user.email, action: "INSTITUCIONS_ALERTA_UPDATE", resource: "InstitucioAlerta", resourceId: id,
      details: { redaccioIa: true }, ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    return NextResponse.json({ redaccioIa: text });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : String(err), "INTERNAL_ERROR", 500);
  }
}
