/**
 * GET /api/dia-d/eleccions/[id]/fitxers/[fid] — foto d'una acta o incidència, desxifrada.
 * Permís diad.actes VIEW (actes) o diad.incidencies VIEW (incidències). Cada descàrrega
 * queda auditada (DIAD_FITXER_VIEW). Mai es cacheja ni s'indexa.
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { CAPCALERES_DIAD, metaReq, noTrobat } from "@/lib/diad";
import { llegeixFitxer } from "@/lib/diad-fitxers";

export const dynamic = "force-dynamic";
type Params = { params: { id: string; fid: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const f = await prisma.diaDFitxer.findFirst({ where: { id: params.fid, eleccioId: params.id } });
  const perm = await checkPermission(f?.incidenciaId ? "diad.incidencies" : "diad.actes", "VIEW");
  if (!perm.ok) return perm.response;
  if (!f) return noTrobat("Fitxer");
  const user = perm.session.user;
  const buf = await llegeixFitxer(f);
  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "DIAD_FITXER_VIEW",
    resource: "DiaDFitxer",
    resourceId: f.id,
    details: { eleccioId: params.id, actaId: f.actaId, incidenciaId: f.incidenciaId, sha256: f.sha256 },
    ...metaReq(req),
  });
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      ...CAPCALERES_DIAD,
      "Content-Type": f.mimeType,
      "Content-Length": String(buf.length),
      "Content-Disposition": `inline; filename="dia-d-${f.id}.jpg"`,
      "X-Content-Type-Options": "nosniff",
      "X-Contingut-Sha256": f.sha256,
    },
  });
}
