import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { tallDe, type FormatClip } from "@/lib/altaveu";
import { comprovaEspai, encuarRender, hashRender } from "@/lib/altaveu-pipeline";
import { CLIP_INCLUDE, carregarConsistori, edicioDe, exportResum, trobaClip } from "@/lib/altaveu-db";

type Params = { params: { slug: string; id: string } };

export const dynamic = "force-dynamic";

async function nomRegidor(espaiId: string, regidorId: string | null): Promise<string | null> {
  if (!regidorId) return null;
  const c = await carregarConsistori(espaiId);
  return c.regidors.get(regidorId)?.nom ?? null;
}

/** GET /api/municipi/[slug]/altaveu/clips/[id]/exportacions */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "VIEW");
  if (!perm.ok) return perm.response;
  const clip = await trobaClip(perm.access.espai.id, params.id);
  if (!clip) return errorResponse("Clip no trobat", "NOT_FOUND", 404);
  const edicio = edicioDe(clip.edicio);
  const regidor = await nomRegidor(clip.espaiId, clip.regidorId);
  return NextResponse.json({ exportacions: clip.exportacions.map((e) => exportResum(e, clip, params.slug, edicio, regidor)) });
}

const schema = z.object({
  formats: z.array(z.enum(["9:16", "1:1", "4:5", "16:9"])).min(1).max(4),
  revisio: z.number().int().min(0),
});

/** Límit d'exportacions per espai i dia (protecció de la CPU del servidor). */
function quotaDiaria(): number {
  const n = parseInt(process.env.ALTAVEU_MAX_EXPORTS_DIA ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : 200;
}

/**
 * POST /api/municipi/[slug]/altaveu/clips/[id]/exportacions — encua el render
 * dels formats demanats amb l'edició actual. Si la font encara no és a punt,
 * queden pendents i s'encuen en arribar a LLEST.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "EDIT");
  if (!perm.ok) return perm.response;
  const clip = await trobaClip(perm.access.espai.id, params.id);
  if (!clip) return errorResponse("Clip no trobat", "NOT_FOUND", 404);

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  if (d.revisio !== clip.revisio) return errorResponse("L'edició ha canviat: desa-la abans d'exportar", "CONFLICT", 409);
  if (["ERROR", "CANCELLAT", "ARXIVAT"].includes(clip.estat)) {
    return errorResponse(clip.estat === "ARXIVAT" ? "La font d'aquest clip s'ha arxivat: restaura-la abans d'exportar" : "Cal tornar a preparar el clip abans d'exportar", "CONFLICT", 409);
  }
  const edicio = edicioDe(clip.edicio);
  if (!edicio) return errorResponse("L'edició del clip no és vàlida", "CONFLICT", 409);
  if (clip.estat === "LLEST" && clip.fontInici !== null && clip.fontFi !== null) {
    const { inici, fi } = tallDe(edicio.trams);
    if (inici < clip.fontInici - 0.05 || fi > clip.fontFi + 0.05) {
      return NextResponse.json({ error: "El tall surt del tros descarregat: cal ampliar la font", code: "CAL_AMPLIAR", cal: "ampliar", inici, fi }, { status: 422 });
    }
  }

  const avui = new Date();
  avui.setHours(0, 0, 0, 0);
  const fetes = await prisma.municipiClipExport.count({ where: { clip: { espaiId: clip.espaiId }, createdAt: { gte: avui } } });
  if (fetes + d.formats.length > quotaDiaria()) return errorResponse("S'ha arribat al límit d'exportacions d'avui per a aquest espai", "RATE_LIMITED", 429);
  const senseEspai = await comprovaEspai(clip.espaiId);
  if (senseEspai) return errorResponse(senseEspai, "INSUFFICIENT_STORAGE", 507);

  const fontLlesta = (clip.estat === "LLEST" || clip.estat === "AMPLIANT") && !!clip.fontPath;
  const ids: string[] = [];
  const esperen: FormatClip[] = [];
  for (const format of Array.from(new Set(d.formats))) {
    const hash = hashRender(edicio, format, clip.fontInici);
    // Ja n'hi ha una d'idèntica en curs: es reaprofita
    const ja = clip.exportacions.find((e) => e.format === format && (e.estat === "PENDENT" || e.estat === "RENDERITZANT") && e.edicioHash === hash);
    if (ja) {
      ids.push(ja.id);
      continue;
    }
    // Les pendents d'aquest format amb una edició anterior queden substituïdes
    const velles = clip.exportacions.filter((e) => e.format === format && e.estat === "PENDENT");
    if (velles.length) await prisma.municipiClipExport.updateMany({ where: { id: { in: velles.map((v) => v.id) }, estat: "PENDENT" }, data: { estat: "CANCELLAT", fase: null } });
    const exp = await prisma.municipiClipExport.create({
      data: {
        clipId: clip.id,
        autorId: perm.session.user.id,
        format,
        edicio: edicio as unknown as Prisma.InputJsonValue,
        edicioHash: hash,
        fase: fontLlesta ? "A la cua" : "Esperant que la font estigui llesta",
      },
    });
    ids.push(exp.id);
    if (fontLlesta) await encuarRender(exp.id, 0);
    else esperen.push(format);
  }
  if (esperen.length) {
    await prisma.municipiClip.update({ where: { id: clip.id }, data: { exportarEnLlest: Array.from(new Set([...clip.exportarEnLlest, ...esperen])) } });
  }

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_ALTAVEU_EXPORT_CREATE", resource: "MunicipiClip", resourceId: clip.id,
    details: { espaiId: perm.access.espai.id, formats: d.formats, exportacions: ids },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  const row = await prisma.municipiClip.findUniqueOrThrow({ where: { id: clip.id }, include: CLIP_INCLUDE });
  const regidor = await nomRegidor(clip.espaiId, clip.regidorId);
  return NextResponse.json(
    { exportacions: row.exportacions.filter((e) => ids.includes(e.id)).map((e) => exportResum(e, row, params.slug, edicio, regidor)) },
    { status: 202 },
  );
}
