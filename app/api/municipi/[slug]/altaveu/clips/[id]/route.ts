import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import {
  DURADA_MIN,
  clipActiu,
  duradaSortida,
  esFormat,
  exportActiu,
  migrarEdicio,
  tallDe,
  type DesarEdicioResponse,
  type EdicioClip,
  type FormatClip,
} from "@/lib/altaveu";
import { abortarAltaveu, altaveuConfig, esborrarFitxersClip, hashRender } from "@/lib/altaveu-pipeline";
import { detallPerApi, permisosClip, trobaClip } from "@/lib/altaveu-db";

type Params = { params: { slug: string; id: string } };

export const dynamic = "force-dynamic";

/** GET /api/municipi/[slug]/altaveu/clips/[id] — detall per a l'editor. */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "VIEW");
  if (!perm.ok) return perm.response;
  const clip = await trobaClip(perm.access.espai.id, params.id);
  if (!clip) return errorResponse("Clip no trobat", "NOT_FOUND", 404);
  return NextResponse.json(await detallPerApi(clip, perm.access, perm.session.user.id));
}

const patchSchema = z.object({
  revisio: z.number().int().min(0),
  titol: z.string().trim().max(200).nullable().optional(),
  edicio: z.unknown().optional(),
});

/** Interval de temps entre auditories del desat automàtic d'un mateix editor. */
const AUDIT_DESAT_MS = 15 * 60_000;

/**
 * PATCH /api/municipi/[slug]/altaveu/clips/[id] — desat (automàtic) de
 * l'edició amb concurrència optimista (`revisio`).
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "EDIT");
  if (!perm.ok) return perm.response;
  const clip = await trobaClip(perm.access.espai.id, params.id);
  if (!clip) return errorResponse("Clip no trobat", "NOT_FOUND", 404);

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;

  if (d.revisio !== clip.revisio) {
    const editor = clip.editorId ? await prisma.user.findUnique({ where: { id: clip.editorId }, select: { id: true, name: true } }) : null;
    return NextResponse.json(
      {
        error: "Algú altre ha editat aquest clip",
        code: "CONFLICT",
        revisio: clip.revisio,
        edicio: clip.edicio,
        editor: editor ? { id: editor.id, name: editor.name ?? "" } : null,
        editatAt: clip.editatAt?.toISOString() ?? null,
      },
      { status: 409 },
    );
  }

  const data: Prisma.MunicipiClipUpdateManyMutationInput = {
    revisio: { increment: 1 },
    editorId: perm.session.user.id,
    editatAt: new Date(),
  };
  if (d.titol !== undefined) data.titol = d.titol || null;

  let edicio: EdicioClip | null = null;
  if (d.edicio !== undefined) {
    try {
      edicio = migrarEdicio(d.edicio);
    } catch (err) {
      const issue = err instanceof z.ZodError ? err.issues[0] : null;
      return errorResponse(`L'edició no és vàlida${issue ? ` (${issue.path.join(".")}: ${issue.message})` : ""}`, "VALIDATION_ERROR", 400);
    }
    if (!edicio.trams.length) return errorResponse("El clip ha de tenir almenys un tram", "INVALID_INTERVAL", 422);
    const cfg = altaveuConfig();
    const durada = duradaSortida(edicio.trams);
    if (durada < DURADA_MIN) return errorResponse("El clip és massa curt", "INVALID_INTERVAL", 422);
    if (durada > cfg.maxTall) return errorResponse(`Un clip pot durar com a màxim ${Math.round(cfg.maxTall / 60)} minuts`, "TOO_LONG", 422);
    const { inici, fi } = tallDe(edicio.trams);
    if (clip.ple.duradaSegons && fi > clip.ple.duradaSegons + 1) return errorResponse("El tall surt de la durada del ple", "INVALID_INTERVAL", 422);
    // Amb la font descarregada, els trams han de caure-hi a dins (si no, cal ampliar-la)
    if (clip.fontPath && clip.fontInici !== null && clip.fontFi !== null && (inici < clip.fontInici - 0.05 || fi > clip.fontFi + 0.05)) {
      return NextResponse.json(
        { error: "El tall surt del tros descarregat: cal ampliar la font", code: "CAL_AMPLIAR", cal: "ampliar", inici, fi },
        { status: 422 },
      );
    }
    data.edicio = edicio as unknown as Prisma.InputJsonValue;
    data.tallInici = inici;
    data.tallFi = fi;
    data.duradaSegons = Math.round(durada * 1000) / 1000;
  }

  const r = await prisma.municipiClip.updateMany({ where: { id: clip.id, revisio: d.revisio }, data });
  if (!r.count) {
    const actual = await prisma.municipiClip.findUnique({ where: { id: clip.id }, select: { revisio: true, edicio: true, editatAt: true, editorId: true } });
    return NextResponse.json(
      { error: "Algú altre ha editat aquest clip", code: "CONFLICT", revisio: actual?.revisio ?? clip.revisio, edicio: actual?.edicio ?? null, editor: null, editatAt: actual?.editatAt?.toISOString() ?? null },
      { status: 409 },
    );
  }

  // Exportacions que han quedat desactualitzades amb aquesta edició
  const exportsDesactualitzats: FormatClip[] = [];
  if (edicio) {
    for (const e of clip.exportacions) {
      if (!esFormat(e.format) || exportsDesactualitzats.includes(e.format)) continue;
      if (e.estat !== "COMPLETAT" && !exportActiu(e.estat)) continue;
      if (hashRender(edicio, e.format, clip.fontInici) !== e.edicioHash) exportsDesactualitzats.push(e.format);
    }
  }

  // El desat automàtic és molt freqüent: s'audita el primer desat de cada sessió d'edició
  const nouTram = !clip.editatAt || Date.now() - clip.editatAt.getTime() > AUDIT_DESAT_MS || clip.editorId !== perm.session.user.id;
  if (nouTram || d.titol !== undefined) {
    await audit({
      userId: perm.session.user.id, userEmail: perm.session.user.email,
      action: "MUNICIPI_ALTAVEU_CLIP_UPDATE", resource: "MunicipiClip", resourceId: clip.id,
      details: { espaiId: perm.access.espai.id, revisio: d.revisio + 1, edicio: !!edicio, titol: d.titol !== undefined },
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
  }

  const body: DesarEdicioResponse = {
    revisio: d.revisio + 1,
    tallInici: (data.tallInici as number | undefined) ?? clip.tallInici,
    tallFi: (data.tallFi as number | undefined) ?? clip.tallFi,
    duradaSegons: (data.duradaSegons as number | undefined) ?? clip.duradaSegons,
    exportsDesactualitzats,
  };
  return NextResponse.json(body);
}

/** DELETE /api/municipi/[slug]/altaveu/clips/[id] — l'autor o qui té altaveu.eliminar. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "EDIT");
  if (!perm.ok) return perm.response;
  const clip = await trobaClip(perm.access.espai.id, params.id);
  if (!clip) return errorResponse("Clip no trobat", "NOT_FOUND", 404);
  if (!permisosClip(perm.access, perm.session.user.id, clip.autorId).eliminar) {
    return errorResponse("Només l'autor o qui té permís per eliminar clips d'altri el pot eliminar", "FORBIDDEN", 403);
  }

  // Atura les feines en curs abans d'esborrar els fitxers
  if (clipActiu(clip.estat)) await prisma.municipiClip.updateMany({ where: { id: clip.id }, data: { estat: "CANCELLAT" } });
  await prisma.municipiClipExport.updateMany({ where: { clipId: clip.id, estat: { in: ["PENDENT", "RENDERITZANT"] } }, data: { estat: "CANCELLAT" } });
  abortarAltaveu(clip.id);
  for (const e of clip.exportacions) abortarAltaveu(e.id);
  await prisma.municipiClip.delete({ where: { id: clip.id } });
  await esborrarFitxersClip(clip.espaiId, clip.id);

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_ALTAVEU_CLIP_DELETE", resource: "MunicipiClip", resourceId: clip.id,
    details: { espaiId: perm.access.espai.id, pleId: clip.pleId, autorId: clip.autorId, exportacions: clip.exportacions.length },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
