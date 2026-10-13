/**
 * GET /api/dia-d/eleccions/[id]/export?tipus=credencials-jez|cobertura|incidencies|resultats
 * XLSX (diad.exportar VIEW). Les credencials contenen DNI: cal també diad.persones.dni.
 * Els resultats no es poden exportar abans del tancament (N-05). Tot queda auditat.
 */
import { NextRequest, NextResponse } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { hasPermission } from "@/lib/permissions";
import { audit } from "@/lib/audit-logger";
import { errorResponse } from "@/lib/api-utils";
import { CAPCALERES_DIAD, carregaEleccio, metaReq, noTrobat } from "@/lib/diad";
import { exportTipusSchema } from "@/lib/diad-schemas";
import { exportaCobertura, exportaCredencials, exportaIncidencies, exportaResultats } from "@/lib/diad-export";
import { dataIso, potDifondreResultats } from "@/lib/diad-core";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
type Params = { params: { id: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.exportar", "VIEW");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const tipus = exportTipusSchema.safeParse(req.nextUrl.searchParams.get("tipus"));
  if (!tipus.success) return errorResponse("Tipus d'exportació invàlid", "VALIDATION_ERROR", 400);
  let buffer: Buffer;
  let files: number | null = null;
  switch (tipus.data) {
    case "credencials-jez": {
      if (!(await hasPermission(user.id, user.role, "diad.persones.dni", "VIEW"))) return errorResponse("Cal permís per veure DNI", "FORBIDDEN", 403);
      const r = await exportaCredencials(e);
      buffer = r.buffer;
      files = r.persones;
      break;
    }
    case "cobertura":
      buffer = await exportaCobertura(e);
      break;
    case "incidencies":
      buffer = await exportaIncidencies(e);
      break;
    case "resultats":
      if (!potDifondreResultats(e, new Date())) return errorResponse("Els resultats no es poden exportar abans del tancament de la votació", "ABANS_DHORA", 423);
      buffer = await exportaResultats(e);
      break;
  }
  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "DIAD_EXPORT",
    resource: "DiaDEleccio",
    resourceId: e.id,
    details: { tipus: tipus.data, files, bytes: buffer.length },
    severity: tipus.data === "credencials-jez" ? "WARN" : "INFO",
    ...metaReq(req),
  });
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      ...CAPCALERES_DIAD,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="dia-d-${tipus.data}-${dataIso(e.data)}.xlsx"`,
    },
  });
}
