import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { PRESET_EXPORT_IDS } from "@/lib/altaveu/cataleg";
import type { SortidaExport } from "@/lib/altaveu/api";
import { requireAltaveuApi, requireProjecte } from "@/lib/altaveu/acces";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { comprovaAprovacioExport } from "@/lib/altaveu/colaboracio/exportacio";
import { PROJECTE_EXPORT_SELECT, comprovaRecursos, contextProjecte, crearExportacions, quotaDiaria } from "@/lib/altaveu/render/exportacions";
import { altaveuConfig, espaiLliureGb } from "@/lib/altaveu/render/feina";
import { estatLot, marcaLot, nouLotId } from "@/lib/altaveu/render/lots";

export const dynamic = "force-dynamic";

const sortida = z.object({ format: z.enum(["9:16", "1:1", "4:5", "16:9"]), preset: z.enum(PRESET_EXPORT_IDS) });
const schema = z.object({
  projectes: z.array(z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/), sortides: z.array(sortida).min(1).max(8).optional() })).min(1).max(20),
  /** sortides per defecte de cada projecte (si no en porta de pròpies) */
  sortides: z.array(sortida).min(1).max(8),
});

/**
 * POST /api/altaveu/exportacions/lot (F10) — exporta diversos projectes (i
 * formats) en un lot. Cada projecte es valida com a l'exportació normal
 * (permís d'edició, aprovació G2, mitjans llestos); els que no es poden
 * exportar es retornen a `omesos` amb el motiu.
 */
export async function POST(req: NextRequest) {
  const g = await requireAltaveuApi("EDIT");
  if (!g.ok) return g.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const lliure = await espaiLliureGb();
  if (lliure !== null && lliure < altaveuConfig().minLliureGb) return errorResponse("No hi ha prou espai al disc del servidor", "INSUFFICIENT_STORAGE", 507);
  const avui = new Date();
  avui.setHours(0, 0, 0, 0);
  let fetes = await prisma.videoExport.count({ where: { autorId: g.session.user.id, tipus: "FINAL", createdAt: { gte: avui } } });
  const lotId = nouLotId();
  const creades: string[] = [];
  const omesos: Array<{ id: string; motiu: string }> = [];
  for (const x of d.projectes) {
    const r = await requireProjecte(x.id, "EDIT");
    if (!r.ok) {
      omesos.push({ id: x.id, motiu: "Sense permís d'edició" });
      continue;
    }
    const p = await prisma.videoProjecte.findUnique({ where: { id: x.id }, select: PROJECTE_EXPORT_SELECT });
    if (!p) {
      omesos.push({ id: x.id, motiu: "No trobat" });
      continue;
    }
    if (await comprovaAprovacioExport(p, r.session, req)) {
      omesos.push({ id: x.id, motiu: "Cal aprovació" });
      continue;
    }
    const estat = await comprovaRecursos(p, contextProjecte(p).edicio);
    if ("resposta" in estat || estat.esperant) {
      omesos.push({ id: x.id, motiu: "Hi ha mitjans que no estan a punt" });
      continue;
    }
    const sortides = (x.sortides ?? d.sortides).filter((s, i, xs) => xs.findIndex((y) => y.format === s.format && y.preset === s.preset) === i) as SortidaExport[];
    if (fetes + sortides.length > quotaDiaria()) {
      omesos.push({ id: x.id, motiu: "Límit d'exportacions d'avui" });
      continue;
    }
    const ids = await crearExportacions(p, r.session.user.id, sortides, "FINAL");
    fetes += ids.length;
    creades.push(...ids);
  }
  await marcaLot(creades, lotId);
  await audit(auditAltaveuParams(g.session, req, { action: "ALTAVEU_EXPORT_CREATE", resource: "VideoExport", resourceId: lotId, espaiId: null, details: { lot: lotId, exportacions: creades.join(","), omesos: omesos.length } }));
  return NextResponse.json({ lotId: creades.length ? lotId : null, exportacions: creades, omesos }, { status: creades.length ? 202 : 422 });
}

/** GET /api/altaveu/exportacions/lot?id= — estat agregat del lot */
export async function GET(req: NextRequest) {
  const g = await requireAltaveuApi("VIEW");
  if (!g.ok) return g.response;
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!/^lot_[a-z0-9]{1,40}$/.test(id)) return errorResponse("Lot no vàlid", "VALIDATION_ERROR", 400);
  const propi = await prisma.videoExport.findFirst({ where: { lotId: id, autorId: g.session.user.id }, select: { id: true } });
  if (!propi) return errorResponse("Lot no trobat", "NOT_FOUND", 404);
  return NextResponse.json({ lotId: id, ...(await estatLot(id)) });
}
