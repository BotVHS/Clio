import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { generarLinies, paraulesDelRang, type SegmentContext, type VisibilitatAltaveu } from "@/lib/altaveu/base";
import { recursosDe, totsElsClips, type Edicio, type LiniaSubtitolV2 } from "@/lib/altaveu/edicio";
import { ID_RE } from "@/lib/altaveu/api";
import { nivellAlMenys, nivellProjecte, potCompartir, potCrear, potGestionarMarca, requireProjecte, transcripcioVisible, visibilitatsPermeses } from "@/lib/altaveu/acces";
import { posicionsCua } from "@/lib/altaveu/cua";
import { reobreSiAprovat } from "@/lib/altaveu/colaboracio/exportacio";
import {
  PLANTILLA_INCLUDE,
  PROJECTE_RESUM_INCLUDE,
  auditAltaveuParams,
  contextAltaveuUsuari,
  edicioAmbRanures,
  edicioComPlantilla,
  edicioDe,
  plantillaResum,
  projecteResum,
  recursosNoCompartibles,
  sincronitzaRecursos,
} from "@/lib/altaveu/db";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

const schema = z.discriminatedUnion("accio", [
  z.object({ accio: z.literal("duplicar"), titol: z.string().trim().min(1).max(200).optional() }),
  z.object({ accio: z.literal("arxivar") }),
  z.object({ accio: z.literal("restaurar") }),
  z.object({ accio: z.literal("regenerar-subtitols"), conservarManuals: z.boolean() }),
  z.object({ accio: z.literal("desar-plantilla"), nom: z.string().trim().min(1).max(120), global: z.boolean().optional(), clips: z.array(z.string().regex(ID_RE)).max(50).optional() }),
  z.object({ accio: z.literal("transferir"), userId: z.string().regex(ID_RE) }),
]);

function segmentsDe(raw: unknown): SegmentContext[] {
  const segs = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as { segments?: unknown }).segments) ? (raw as { segments: unknown[] }).segments : [];
  return segs.filter((s): s is SegmentContext => !!s && typeof s === "object" && typeof (s as SegmentContext).start === "number");
}

/** Regenera els subtítols lligats als clips de vídeo a partir de la transcripció dels recursos. */
function regeneraSubtitols(e: Edicio, transcripcions: Map<string, SegmentContext[]>, conservarManuals: boolean): Edicio {
  const noves: LiniaSubtitolV2[] = [];
  for (const { clip } of totsElsClips(e)) {
    if (clip.tipus !== "video" || !clip.recursId) continue;
    const segs = transcripcions.get(clip.recursId);
    if (!segs?.length) continue;
    const { paraules } = paraulesDelRang(segs, clip.entrada, clip.sortida);
    const linies = generarLinies(paraules, [{ inici: clip.entrada, fi: clip.sortida }], {
      maxCaractersLinia: e.subtitols.maxCaractersLinia,
      maxLinies: e.subtitols.maxLinies,
      paraulesPerGrup: e.subtitols.plantilla === "paraula" ? e.subtitols.paraulesPerGrup ?? 2 : undefined,
    });
    noves.push(...linies.map((l) => ({ ...l, clipId: clip.id })));
  }
  const manuals = conservarManuals ? e.subtitols.linies.filter((l) => l.manual) : [];
  const conserva = manuals.filter((m) => !noves.some((n) => n.clipId === m.clipId && n.inici < m.fi && n.fi > m.inici));
  // Les línies lliures (sense clip) es conserven sempre
  const lliures = e.subtitols.linies.filter((l) => !l.clipId && !l.manual);
  return { ...e, subtitols: { ...e.subtitols, linies: [...noves, ...conserva, ...lliures] } };
}

/** POST /api/altaveu/projectes/[id]/accions */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const { ctx, session, projecte } = r;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Acció no vàlida", "VALIDATION_ERROR", 400);
  const a = parsed.data;
  const editor = nivellAlMenys(r.nivell, "EDIT");
  const base = { resource: "VideoProjecte", resourceId: projecte.id, espaiId: projecte.espaiMunicipalId };
  const row = await prisma.videoProjecte.findUnique({
    where: { id: projecte.id },
    select: { id: true, titol: true, descripcio: true, edicio: true, revisio: true, formatPrincipal: true, duradaSegons: true, visibilitat: true, origenTipus: true, origenRef: true, pleId: true, regidorId: true, marcaId: true, recursos: { select: { recursId: true } } },
  });
  if (!row) return errorResponse("Projecte no trobat", "NOT_FOUND", 404);

  if (a.accio === "duplicar") {
    // Conserva l'àmbit (§3.5, regla 5): cal poder crear-hi
    if (!potCrear(ctx, projecte.espaiMunicipalId)) return errorResponse("No pots crear projectes aquí", "FORBIDDEN", 403);
    const vis = visibilitatsPermeses(ctx, projecte.espaiMunicipalId).includes(row.visibilitat as VisibilitatAltaveu) ? row.visibilitat : projecte.espaiMunicipalId ? "ESPAI" : "PRIVAT";
    const nou = await prisma.$transaction(async (tx) => {
      const p = await tx.videoProjecte.create({
        data: {
          titol: (a.titol ?? `${row.titol} (còpia)`).slice(0, 200),
          descripcio: row.descripcio,
          propietariId: session.user.id,
          espaiMunicipalId: projecte.espaiMunicipalId,
          visibilitat: vis,
          origenTipus: row.origenTipus,
          origenRef: row.origenRef,
          pleId: row.pleId,
          regidorId: row.regidorId,
          edicio: row.edicio as Prisma.InputJsonValue,
          formatPrincipal: row.formatPrincipal,
          duradaSegons: row.duradaSegons,
          marcaId: row.marcaId,
          editorId: session.user.id,
          editatAt: new Date(),
        },
        select: { id: true },
      });
      await sincronitzaRecursos(tx, p.id, row.recursos.map((x) => x.recursId));
      return p;
    });
    await audit(auditAltaveuParams(session, req, { ...base, action: "ALTAVEU_PROJECTE_DUPLICATE", details: { nouId: nou.id } }));
    const creat = await prisma.videoProjecte.findUniqueOrThrow({ where: { id: nou.id }, include: PROJECTE_RESUM_INCLUDE });
    const posicions = await posicionsCua().catch(() => new Map<string, number>());
    return NextResponse.json({ projecte: projecteResum(creat, ctx, posicions) }, { status: 201 });
  }

  if (!editor) return errorResponse("No pots editar aquest projecte", "FORBIDDEN", 403);

  if (a.accio === "arxivar" || a.accio === "restaurar") {
    await prisma.videoProjecte.update({ where: { id: row.id }, data: { estat: a.accio === "arxivar" ? "ARXIVAT" : "ESBORRANY" } });
    await audit(auditAltaveuParams(session, req, { ...base, action: a.accio === "arxivar" ? "ALTAVEU_PROJECTE_ARCHIVE" : "ALTAVEU_PROJECTE_RESTORE" }));
    return NextResponse.json({ ok: true });
  }

  if (a.accio === "regenerar-subtitols") {
    const e = edicioDe(row.edicio);
    const recursos = await prisma.videoRecurs.findMany({ where: { id: { in: recursosDe(e) } }, select: { id: true, transcripcio: true, origenTipus: true, espaiMunicipalId: true } });
    // Seguretat (S12): sense el permís municipal `plens`, no es generen subtítols de les transcripcions dels plens
    const transcripcions = new Map(recursos.filter((x) => transcripcioVisible(ctx, x)).map((x) => [x.id, segmentsDe(x.transcripcio)]));
    const nova = regeneraSubtitols(e, transcripcions, a.conservarManuals);
    // Canvi d'edició: un projecte APROVAT torna a ESBORRANY (G2), com en desar
    const u = await prisma.$transaction(async (tx) => {
      const x = await tx.videoProjecte.updateMany({
        where: { id: row.id, revisio: row.revisio },
        data: { edicio: nova as unknown as Prisma.InputJsonValue, revisio: { increment: 1 }, editorId: session.user.id, editatAt: new Date() },
      });
      if (x.count) await reobreSiAprovat(tx, row.id, session.user.id, row.revisio + 1, true);
      return x;
    });
    if (!u.count) return NextResponse.json({ codi: "CONFLICTE", revisio: row.revisio, error: "Algú altre ha desat aquest projecte", code: "CONFLICT" }, { status: 409 });
    await audit(auditAltaveuParams(session, req, { ...base, action: "ALTAVEU_PROJECTE_SUBTITOLS", details: { linies: nova.subtitols.linies.length, conservarManuals: a.conservarManuals } }));
    return NextResponse.json({ revisio: row.revisio + 1, edicio: nova });
  }

  if (a.accio === "desar-plantilla") {
    const global = !!a.global;
    let edicio = edicioComPlantilla(edicioDe(row.edicio), a.clips);
    // Seguretat (S11): els mitjans que l'usuari no pot compartir (d'altres usuaris o que només veu a
    // través del projecte) es converteixen en ranures; si en queda algun en un altre lloc, 422
    const noCompartibles = await recursosNoCompartibles(ctx, recursosDe(edicio), global);
    if (noCompartibles.length) {
      edicio = edicioAmbRanures(edicio, noCompartibles);
      const queden = recursosDe(edicio).filter((x) => noCompartibles.includes(x));
      if (queden.length) return NextResponse.json({ codi: "RECURSOS_ALIENS", error: "La plantilla conté mitjans d'altres persones: converteix-los en ranures", code: "RECURSOS_ALIENS" }, { status: 422 });
    }
    // Una plantilla global no pot contenir recursos amb àmbit (les ranures buides sí)
    const restants = recursosDe(edicio);
    if (global) {
      if (!potGestionarMarca(ctx, null, true)) return errorResponse("No pots crear plantilles globals", "FORBIDDEN", 403);
      if (restants.length) {
        const ambit = await prisma.videoRecurs.count({ where: { id: { in: restants }, espaiMunicipalId: { not: null } } });
        if (ambit) return NextResponse.json({ codi: "AMBIT_INCOMPATIBLE", error: "La plantilla conté mitjans d'un municipi: converteix-los en ranures", code: "AMBIT_INCOMPATIBLE" }, { status: 422 });
      }
    } else if (projecte.espaiMunicipalId ? !potGestionarMarca(ctx, projecte.espaiMunicipalId) : ctx.global !== "EDIT") {
      return errorResponse("No pots crear plantilles aquí", "FORBIDDEN", 403);
    }
    const p = await prisma.videoPlantilla.create({
      data: {
        nom: a.nom,
        descripcio: null,
        propietariId: session.user.id,
        espaiMunicipalId: global ? null : projecte.espaiMunicipalId,
        global,
        formatPrincipal: edicio.formatPrincipal,
        edicio: edicio as unknown as Prisma.InputJsonValue,
      },
      include: PLANTILLA_INCLUDE,
    });
    await audit(auditAltaveuParams(session, req, { action: "ALTAVEU_PLANTILLA_CREATE", resource: "VideoPlantilla", resourceId: p.id, espaiId: p.espaiMunicipalId, details: { projecteId: row.id, global } }));
    return NextResponse.json({ plantilla: plantillaResum(p, ctx) }, { status: 201 });
  }

  // transferir
  if (!potCompartir(ctx, projecte)) return errorResponse("Només el propietari pot transferir el projecte", "FORBIDDEN", 403);
  if (a.userId === session.user.id) return errorResponse("Ja n'ets el propietari", "VALIDATION_ERROR", 422);
  const destCtx = await contextAltaveuUsuari(a.userId);
  // El nou propietari ha de poder editar-lo (accés en viu a l'espai o a la secció)
  const potRebre = !!destCtx && (projecte.espaiMunicipalId ? destCtx.espais.get(projecte.espaiMunicipalId)?.nivell === "EDIT" : destCtx.global === "EDIT");
  if (!potRebre || nivellProjecte(destCtx!, { ...projecte, propietariId: a.userId }) !== "EDIT") return errorResponse("Aquest usuari no pot rebre el projecte", "VALIDATION_ERROR", 422);
  await prisma.$transaction([
    prisma.videoProjecte.update({ where: { id: row.id }, data: { propietariId: a.userId } }),
    prisma.videoProjecteMembre.deleteMany({ where: { projecteId: row.id, userId: a.userId } }),
    // L'antic propietari es queda com a editor
    prisma.videoProjecteMembre.upsert({
      where: { projecteId_userId: { projecteId: row.id, userId: session.user.id } },
      create: { projecteId: row.id, userId: session.user.id, rol: "EDITOR", afegitPerId: session.user.id },
      update: { rol: "EDITOR" },
    }),
  ]);
  await audit(auditAltaveuParams(session, req, { ...base, action: "ALTAVEU_PROJECTE_TRANSFER", details: { deUserId: session.user.id, aUserId: a.userId } }));
  return NextResponse.json({ ok: true });
}
