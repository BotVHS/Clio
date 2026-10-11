import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import type { PrevisualitzacioResponse } from "@/lib/altaveu/api";
import { requireProjecte } from "@/lib/altaveu/acces";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { abortar } from "@/lib/altaveu/cua";
import { esborrarFitxersExport } from "@/lib/altaveu/render/feina";
import { PROJECTE_EXPORT_SELECT, comprovaRecursos, contextProjecte, crearExportacions, resumsDe } from "@/lib/altaveu/render/exportacions";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

const schema = z.object({
  revisio: z.number().int().min(0),
  format: z.enum(["9:16", "1:1", "4:5", "16:9"]),
});

/**
 * POST /api/altaveu/projectes/[id]/previsualitzacio — «previsualització
 * exacta»: render 360p (ultrafast, des dels proxys) del projecte sencer en un
 * format. Substitueix les previsualitzacions anteriors del projecte (les
 * cancel·la i n'esborra els fitxers). Passa davant de les exportacions finals.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const p = await prisma.videoProjecte.findUnique({ where: { id: params.id }, select: { ...PROJECTE_EXPORT_SELECT, revisio: true } });
  if (!p) return errorResponse("Projecte no trobat", "NOT_FOUND", 404);
  if (parsed.data.revisio !== p.revisio) return errorResponse("L'edició ha canviat: desa-la abans de previsualitzar", "CONFLICT", 409);
  const { edicio } = contextProjecte(p);
  const estat = await comprovaRecursos(p, edicio);
  if ("resposta" in estat) return estat.resposta;
  if (estat.esperant) return errorResponse("Encara s'estan preparant alguns mitjans", "CONFLICT", 409);

  // Substitueix les anteriors
  const anteriors = await prisma.videoExport.findMany({ where: { projecteId: p.id, tipus: "PREVISUALITZACIO" }, select: { id: true, estat: true, path: true, srtPath: true, posterPath: true } });
  for (const a of anteriors) {
    if (a.estat === "PENDENT" || a.estat === "RENDERITZANT") {
      await prisma.videoExport.updateMany({ where: { id: a.id }, data: { estat: "CANCELLAT", fase: null } });
      abortar(a.id);
    }
    await esborrarFitxersExport(a);
  }
  if (anteriors.length) await prisma.videoExport.deleteMany({ where: { id: { in: anteriors.map((a) => a.id) } } });

  const [id] = await crearExportacions(p, r.session.user.id, [{ format: parsed.data.format, preset: "web" }], "PREVISUALITZACIO");
  await audit(auditAltaveuParams(r.session, req, { action: "ALTAVEU_EXPORT_PREVIEW", resource: "VideoProjecte", resourceId: p.id, espaiId: p.espaiMunicipalId, details: { format: parsed.data.format, exportacio: id } }));
  const [exportacio] = await resumsDe([id], p);
  const body: PrevisualitzacioResponse = { exportacio };
  return NextResponse.json(body, { status: 202 });
}
