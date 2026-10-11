import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit-logger";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { abortar, posicionsCua } from "@/lib/altaveu/cua";
import { esborrarFitxersExport } from "@/lib/altaveu/render/feina";
import { requireExport, resumExport } from "@/lib/altaveu/render/exportacions";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/** GET /api/altaveu/exportacions/[id] — detall (accés pel projecte). */
export async function GET(_req: NextRequest, { params }: Params) {
  const r = await requireExport(params.id, "VIEW");
  if (!r.ok) return r.response;
  return NextResponse.json({ exportacio: resumExport(r.exp, r.projecte, await posicionsCua()) });
}

/**
 * DELETE /api/altaveu/exportacions/[id] — l'autor (amb edició) o qui pot
 * eliminar el projecte. Cancel·la el render si és en curs i n'esborra els fitxers.
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const r = await requireExport(params.id, "ELIMINAR");
  if (!r.ok) return r.response;
  const e = r.exp;
  if (e.estat === "PENDENT" || e.estat === "RENDERITZANT") {
    await prisma.videoExport.updateMany({ where: { id: e.id }, data: { estat: "CANCELLAT" } });
    abortar(e.id);
  }
  await prisma.videoExport.deleteMany({ where: { id: e.id } });
  await esborrarFitxersExport(e);
  await audit(
    auditAltaveuParams(r.session, req, {
      action: "ALTAVEU_EXPORT_DELETE",
      resource: "VideoExport",
      resourceId: e.id,
      espaiId: r.projecte.espaiMunicipalId,
      details: { projecteId: e.projecteId, format: e.format, preset: e.preset, estat: e.estat },
    }),
  );
  return new NextResponse(null, { status: 204 });
}
