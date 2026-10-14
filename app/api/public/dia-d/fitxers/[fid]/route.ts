/**
 * GET /api/public/dia-d/fitxers/[fid] — foto d'una acta (mesa accessible) o d'una incidència
 * (visible per a l'actor), desxifrada. Auditada.
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit-logger";
import { CAPCALERES_DIAD, metaReq, noTrobat } from "@/lib/diad";
import { autorAudit, potMesa, requireActorDiaD } from "@/lib/diad-acces";
import { carregaElement } from "@/lib/diad-triatge";
import { llegeixFitxer } from "@/lib/diad-fitxers";

export const dynamic = "force-dynamic";
type Params = { params: { fid: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  const f = await prisma.diaDFitxer.findFirst({ where: { id: params.fid, eleccioId: a.eleccioId }, include: { acta: { include: { mesa: true } } } });
  if (!f) return noTrobat("Fitxer");
  const permes = f.acta ? potMesa(a, f.acta.mesa, true) : f.incidenciaId ? !!(await carregaElement(a, "INCIDENCIA", f.incidenciaId)) : false;
  if (!permes) return noTrobat("Fitxer");
  const buf = await llegeixFitxer(f);
  await audit({ ...autorAudit(a), action: "DIAD_FITXER_VIEW", resource: "DiaDFitxer", resourceId: f.id, details: { eleccioId: a.eleccioId, personaId: a.personaId, actaId: f.actaId, incidenciaId: f.incidenciaId }, ...metaReq(req) });
  return new NextResponse(new Uint8Array(buf), {
    headers: { ...CAPCALERES_DIAD, "Content-Type": f.mimeType, "Content-Length": String(buf.length), "X-Content-Type-Options": "nosniff", "Content-Disposition": `inline; filename="dia-d-${f.id}.jpg"` },
  });
}
