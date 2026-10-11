import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { regenerarSubtitols, tallDe } from "@/lib/altaveu";
import { abortarAltaveu, altaveuConfig, comprovaEspai, dirClip, encuarPreparacio } from "@/lib/altaveu-pipeline";
import { CLIP_INCLUDE, edicioDe, resumPerApi, segmentsContext, trobaClip } from "@/lib/altaveu-db";

type Params = { params: { slug: string; id: string } };

const temps = z.number().finite().min(0).max(24 * 3600);
const schema = z.discriminatedUnion("accio", [
  z.object({ accio: z.literal("cancellar") }),
  z.object({ accio: z.literal("reintentar") }),
  z.object({ accio: z.literal("ampliar"), inici: temps, fi: temps }),
  z.object({ accio: z.literal("restaurar") }),
  z.object({ accio: z.literal("duplicar"), titol: z.string().trim().max(200).optional() }),
  z.object({ accio: z.literal("regenerar-subtitols"), conservarManuals: z.boolean() }),
]);

/** Enllaç dur (mateix disc) o còpia dels fitxers de la font d'un clip a un altre. */
async function copiaFitxer(origen: string | null, desti: string): Promise<string | null> {
  if (!origen) return null;
  const a = resolvePhysicalPath(origen);
  const b = resolvePhysicalPath(desti);
  await fs.mkdir(path.dirname(b), { recursive: true });
  try {
    await fs.link(a, b);
  } catch {
    try {
      await fs.copyFile(a, b);
    } catch {
      return null;
    }
  }
  return desti;
}

/** POST /api/municipi/[slug]/altaveu/clips/[id]/accions */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "EDIT");
  if (!perm.ok) return perm.response;
  const clip = await trobaClip(perm.access.espai.id, params.id);
  if (!clip) return errorResponse("Clip no trobat", "NOT_FOUND", 404);

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Acció no vàlida", "VALIDATION_ERROR", 400);
  const a = parsed.data;
  const cfg = altaveuConfig();
  let resultatId = clip.id;
  let status = 200;

  if (a.accio === "cancellar") {
    if (clip.estat === "AMPLIANT") {
      // La font anterior continua sent vàlida
      await prisma.municipiClip.updateMany({ where: { id: clip.id, estat: "AMPLIANT" }, data: { estat: "LLEST", progres: 100, fase: null } });
    } else if (["PENDENT", "DESCARREGANT", "PREPARANT"].includes(clip.estat)) {
      await prisma.municipiClip.updateMany({ where: { id: clip.id, estat: clip.estat }, data: { estat: "CANCELLAT", fase: null, exportarEnLlest: [] } });
      await prisma.municipiClipExport.updateMany({ where: { clipId: clip.id, estat: "PENDENT" }, data: { estat: "CANCELLAT", fase: null } });
    } else {
      return errorResponse("Aquest clip no s'està preparant", "CONFLICT", 409);
    }
    abortarAltaveu(clip.id);
  } else if (a.accio === "reintentar" || a.accio === "restaurar") {
    const permesos = a.accio === "reintentar" ? ["ERROR", "CANCELLAT"] : ["ARXIVAT", "ERROR", "CANCELLAT"];
    if (!permesos.includes(clip.estat)) return errorResponse(a.accio === "reintentar" ? "Aquest clip no ha fallat" : "Aquest clip no està arxivat", "CONFLICT", 409);
    const senseEspai = await comprovaEspai(clip.espaiId);
    if (senseEspai) return errorResponse(senseEspai, "INSUFFICIENT_STORAGE", 507);
    const intents = clip.intents + 1;
    const r = await prisma.municipiClip.updateMany({
      where: { id: clip.id, estat: clip.estat },
      data: { estat: "PENDENT", progres: 0, fase: "A la cua", error: null, intents },
    });
    if (!r.count) return errorResponse("L'estat del clip ha canviat: torna-ho a provar", "CONFLICT", 409);
    await encuarPreparacio(clip.id, intents);
  } else if (a.accio === "ampliar") {
    if (clip.estat !== "LLEST") return errorResponse("Només es pot ampliar la font d'un clip llest per editar", "CONFLICT", 409);
    const inici = Math.max(0, Math.min(a.inici, a.fi));
    const fi = clip.ple.duradaSegons ? Math.min(clip.ple.duradaSegons, Math.max(a.inici, a.fi)) : Math.max(a.inici, a.fi);
    const ini2 = Math.min(inici, clip.fontInici ?? inici);
    const fi2 = Math.max(fi, clip.fontFi ?? fi);
    if (fi - inici < 1) return errorResponse("L'interval no és vàlid", "INVALID_INTERVAL", 422);
    if (fi2 - ini2 > cfg.maxTall + 2 * cfg.marge + 600) return errorResponse("La font ampliada seria massa llarga", "TOO_LONG", 422);
    const senseEspai = await comprovaEspai(clip.espaiId);
    if (senseEspai) return errorResponse(senseEspai, "INSUFFICIENT_STORAGE", 507);
    const intents = clip.intents + 1;
    const r = await prisma.municipiClip.updateMany({
      where: { id: clip.id, estat: "LLEST" },
      data: { estat: "AMPLIANT", progres: 0, fase: "Ampliant la font", error: null, intents },
    });
    if (!r.count) return errorResponse("L'estat del clip ha canviat: torna-ho a provar", "CONFLICT", 409);
    await encuarPreparacio(clip.id, intents, { inici, fi });
  } else if (a.accio === "duplicar") {
    const nou = await prisma.municipiClip.create({
      data: {
        espaiId: clip.espaiId,
        pleId: clip.pleId,
        autorId: perm.session.user.id,
        editorId: perm.session.user.id,
        titol: a.titol || (clip.titol ? `${clip.titol} (còpia)`.slice(0, 200) : null),
        estat: "PENDENT",
        fase: "A la cua",
        origenTipus: clip.origenTipus,
        origenInici: clip.origenInici,
        origenFi: clip.origenFi,
        origenRef: clip.origenRef,
        regidorId: clip.regidorId,
        tallInici: clip.tallInici,
        tallFi: clip.tallFi,
        duradaSegons: clip.duradaSegons,
        edicio: clip.edicio as Prisma.InputJsonValue,
      },
    });
    // Si la font ja és a punt, es reaprofita (enllaç dur) en lloc de tornar-la a descarregar
    let reaprofitat = false;
    if (clip.estat === "LLEST" && clip.fontPath && clip.proxyPath) {
      const dir = dirClip(clip.espaiId, nou.id);
      const font = await copiaFitxer(clip.fontPath, `${dir}/font.mp4`);
      const proxy = await copiaFitxer(clip.proxyPath, `${dir}/proxy.mp4`);
      if (font && proxy) {
        await prisma.municipiClip.update({
          where: { id: nou.id },
          data: {
            estat: "LLEST", progres: 100, fase: null,
            fontInici: clip.fontInici, fontFi: clip.fontFi, fontPath: font, proxyPath: proxy,
            fontMida: clip.fontMida, proxyMida: clip.proxyMida, fontAmplada: clip.fontAmplada, fontAlcada: clip.fontAlcada, fontFps: clip.fontFps,
            spritePath: await copiaFitxer(clip.spritePath, `${dir}/sprite.jpg`),
            spriteMeta: (clip.spriteMeta ?? undefined) as Prisma.InputJsonValue | undefined,
            onaPath: await copiaFitxer(clip.onaPath, `${dir}/ona.json`),
            posterPath: await copiaFitxer(clip.posterPath, `${dir}/poster.jpg`),
            plans: (clip.plans ?? undefined) as Prisma.InputJsonValue | undefined,
            fontFormat: clip.fontFormat,
          },
        });
        reaprofitat = true;
      }
    }
    if (!reaprofitat) await encuarPreparacio(nou.id, 0);
    resultatId = nou.id;
    status = 201;
  } else {
    const edicio = edicioDe(clip.edicio);
    if (!edicio) return errorResponse("L'edició del clip no és vàlida", "CONFLICT", 409);
    const ple = await prisma.municipiPle.findUnique({ where: { id: clip.pleId }, select: { id: true, transcripcio: true, parlantsRegidors: true, segmentsRegidors: true } });
    if (!ple) return errorResponse("Ple no trobat", "NOT_FOUND", 404);
    const { inici, fi } = tallDe(edicio.trams);
    const { segments } = await segmentsContext(ple, inici - 1, fi + 1);
    const nova = { ...edicio, subtitols: regenerarSubtitols(edicio, segments, a.conservarManuals) };
    await prisma.municipiClip.update({
      where: { id: clip.id },
      data: { edicio: nova as unknown as Prisma.InputJsonValue, revisio: { increment: 1 }, editorId: perm.session.user.id, editatAt: new Date() },
    });
  }

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_ALTAVEU_CLIP_ACCIO", resource: "MunicipiClip", resourceId: clip.id,
    details: { espaiId: perm.access.espai.id, accio: a.accio, ...(resultatId !== clip.id ? { nouClipId: resultatId } : {}) },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  const row = await prisma.municipiClip.findUniqueOrThrow({ where: { id: resultatId }, include: CLIP_INCLUDE });
  return NextResponse.json({ clip: await resumPerApi(row, params.slug) }, { status });
}
