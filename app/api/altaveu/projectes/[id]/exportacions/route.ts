import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { PRESET_EXPORT_IDS } from "@/lib/altaveu/cataleg";
import type { CrearExportacionsResponse, SortidaExport } from "@/lib/altaveu/api";
import { requireProjecte } from "@/lib/altaveu/acces";
import { auditAltaveuParams, EXPORT_INCLUDE } from "@/lib/altaveu/db";
import { posicionsCua } from "@/lib/altaveu/cua";
import { altaveuConfig, espaiLliureGb } from "@/lib/altaveu/render/feina";
import { comprovaAprovacioExport } from "@/lib/altaveu/colaboracio/exportacio";
import { marcaLot, nouLotId } from "@/lib/altaveu/render/lots";
import { PROJECTE_EXPORT_SELECT, comprovaRecursos, contextProjecte, crearExportacions, quotaDiaria, resumExport, resumsDe } from "@/lib/altaveu/render/exportacions";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/** GET /api/altaveu/projectes/[id]/exportacions[?tipus=PREVISUALITZACIO] */
export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const tipus = req.nextUrl.searchParams.get("tipus") === "PREVISUALITZACIO" ? "PREVISUALITZACIO" : "FINAL";
  const p = await prisma.videoProjecte.findUnique({ where: { id: params.id }, select: PROJECTE_EXPORT_SELECT });
  if (!p) return errorResponse("Projecte no trobat", "NOT_FOUND", 404);
  const [rows, posicions] = await Promise.all([
    prisma.videoExport.findMany({ where: { projecteId: p.id, tipus }, include: EXPORT_INCLUDE, orderBy: { createdAt: "desc" }, take: 100 }),
    posicionsCua(),
  ]);
  const c = contextProjecte(p);
  return NextResponse.json({ exportacions: rows.map((e) => resumExport(e, p, posicions, c)) });
}

const schema = z.object({
  revisio: z.number().int().min(0),
  sortides: z
    .array(z.object({ format: z.enum(["9:16", "1:1", "4:5", "16:9"]), preset: z.enum(PRESET_EXPORT_IDS) }))
    .min(1)
    .max(8),
  /** v3 (C10, P3): exporta una altra seqüència (null o absent = la principal) */
  sequenciaId: z.string().min(1).max(64).nullable().optional(),
  /** v3 (F10, P6): totes les sortides formen un lot (VideoExport.lotId) */
  lot: z.boolean().optional(),
});

/**
 * POST /api/altaveu/projectes/[id]/exportacions — encua el render de les
 * sortides demanades amb l'edició desada (`revisio`). Si algun recurs encara
 * s'està preparant, les sortides queden a `exportarEnLlest` (`enEspera`).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const p = await prisma.videoProjecte.findUnique({ where: { id: params.id }, select: { ...PROJECTE_EXPORT_SELECT, revisio: true, exportarEnLlest: true } });
  if (!p) return errorResponse("Projecte no trobat", "NOT_FOUND", 404);
  if (d.revisio !== p.revisio) return errorResponse("L'edició ha canviat: desa-la abans d'exportar", "CONFLICT", 409);
  // v3 (G2, P7): l'àmbit pot exigir aprovació abans d'exportar
  const senseAprovacio = await comprovaAprovacioExport(p, r.session, req);
  if (senseAprovacio) return senseAprovacio;

  const { edicio } = contextProjecte(p);
  const estat = await comprovaRecursos(p, edicio);
  if ("resposta" in estat) return estat.resposta;

  const avui = new Date();
  avui.setHours(0, 0, 0, 0);
  const fetes = await prisma.videoExport.count({ where: { autorId: r.session.user.id, tipus: "FINAL", createdAt: { gte: avui } } });
  if (fetes + d.sortides.length > quotaDiaria()) return errorResponse("Has arribat al límit d'exportacions d'avui", "RATE_LIMITED", 429);
  const lliure = await espaiLliureGb();
  const min = altaveuConfig().minLliureGb;
  if (lliure !== null && lliure < min) return errorResponse(`No hi ha prou espai al disc del servidor (${lliure.toFixed(1)} GB lliures)`, "INSUFFICIENT_STORAGE", 507);

  // Sortides úniques
  const sortides = d.sortides.filter((s, i) => d.sortides.findIndex((x) => x.format === s.format && x.preset === s.preset) === i) as SortidaExport[];
  let ids: string[] = [];
  let enEspera: SortidaExport[] | undefined;
  if (estat.esperant) {
    const actuals = (Array.isArray(p.exportarEnLlest) ? p.exportarEnLlest : []) as unknown as SortidaExport[];
    // La seqüència es conserva: si no, l'exportació diferida renderitzaria la principal
    const seq = d.sequenciaId ?? null;
    // …i el lot (F10): les sortides diferides comparteixen lotId quan es creïn
    const lotId = d.lot ? nouLotId() : null;
    const ambSeq = sortides.map((s) => ({ ...s, ...(seq ? { sequenciaId: seq } : {}), ...(lotId ? { lotId } : {}) }));
    const noves = ambSeq.filter((s) => !actuals.some((a) => a.format === s.format && a.preset === s.preset && (a.sequenciaId ?? null) === seq));
    await prisma.videoProjecte.update({ where: { id: p.id }, data: { exportarEnLlest: [...actuals, ...noves] as unknown as Prisma.InputJsonValue } });
    enEspera = ambSeq;
  } else {
    ids = await crearExportacions(p, r.session.user.id, sortides, "FINAL", d.sequenciaId ?? null);
    if (d.lot) await marcaLot(ids);
  }

  await audit(
    auditAltaveuParams(r.session, req, {
      action: "ALTAVEU_EXPORT_CREATE",
      resource: "VideoProjecte",
      resourceId: p.id,
      espaiId: p.espaiMunicipalId,
      details: { sortides: sortides.map((s) => `${s.format}:${s.preset}`).join(","), exportacions: ids.join(","), enEspera: !!enEspera },
    }),
  );
  const body: CrearExportacionsResponse = { exportacions: await resumsDe(ids, p), ...(enEspera ? { enEspera } : {}) };
  return NextResponse.json(body, { status: 202 });
}
