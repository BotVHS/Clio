import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { esFormat, exportActiu, type FormatClip, type VisibilitatAltaveu } from "@/lib/altaveu/base";
import { parseEdicioV2, recursosDe, validaEdicio, type Edicio, type RecursValidacio } from "@/lib/altaveu/edicio";
import { duradaProjecte } from "@/lib/altaveu/temps";
import { aplicaDif, hashJson, type OpDif } from "@/lib/altaveu/estructura";
import { ID_RE, type ConflicteRevisio, type DesarProjecteResponse } from "@/lib/altaveu/api";
import { filtreRecursosVisibles, potCompartir, potEliminarProjecte, requireProjecte, visibilitatsPermeses } from "@/lib/altaveu/acces";
import { abortar } from "@/lib/altaveu/cua";
import {
  PROJECTE_DETALL_INCLUDE,
  auditAltaveuParams,
  esVisibleMarcaPlantilla,
  esborrarFitxersProjecte,
  hashRenderV2,
  projecteDetall,
  revisionsRecursos,
  sincronitzaRecursos,
} from "@/lib/altaveu/db";
import { reobreSiAprovat } from "@/lib/altaveu/colaboracio/exportacio";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/** GET /api/altaveu/projectes/[id] — detall per a l'editor. */
export async function GET(_req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const row = await prisma.videoProjecte.findUnique({ where: { id: params.id }, include: PROJECTE_DETALL_INCLUDE });
  if (!row) return errorResponse("Projecte no trobat", "NOT_FOUND", 404);
  // Retenció: la darrera obertura d'un projecte manté vius els seus recursos (§4)
  const ids = row.recursos.map((x) => x.recurs.id);
  if (ids.length) prisma.videoRecurs.updateMany({ where: { id: { in: ids } }, data: { usatAt: new Date() } }).catch(() => null);
  return NextResponse.json(await projecteDetall(row, r.ctx, r.nivell === "EDIT" ? "EDIT" : "VIEW"));
}

const patchSchema = z.object({
  revisio: z.number().int().min(0),
  titol: z.string().trim().min(1).max(200).optional(),
  descripcio: z.string().trim().max(2000).nullable().optional(),
  edicio: z.unknown().optional(),
  // Rendiment: pedaç sobre l'edició desada (lib/altaveu/estructura.ts)
  edicioPedac: z.object({ ops: z.array(z.unknown()).max(5000), hash: z.string().min(1).max(16) }).optional(),
  visibilitat: z.enum(["PRIVAT", "ESPAI", "ORGANITZACIO"]).optional(),
  marcaId: z.string().regex(ID_RE).nullable().optional(),
});

/** Interval entre auditories del desat automàtic d'un mateix editor. */
const AUDIT_DESAT_MS = 15 * 60_000;

function conflicte(revisio: number) {
  const body: ConflicteRevisio & { error: string; code: string } = { codi: "CONFLICTE", revisio, error: "Algú altre ha desat aquest projecte", code: "CONFLICT" };
  return NextResponse.json(body, { status: 409 });
}

/**
 * PATCH /api/altaveu/projectes/[id] — desat (automàtic) amb concurrència
 * optimista (`revisio`). Valida l'edició contra els recursos (ampliar, tipus,
 * no-barreja d'àmbits) i adopta l'àmbit del primer recurs municipal.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "EDIT");
  if (!r.ok) return r.response;
  const { ctx, session } = r;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;

  const actual = await prisma.videoProjecte.findUnique({
    where: { id: params.id },
    select: {
      id: true,
      revisio: true,
      espaiMunicipalId: true,
      visibilitat: true,
      propietariId: true,
      editorId: true,
      editatAt: true,
      membres: { select: { userId: true, rol: true } },
      recursos: { select: { recursId: true } },
      exportacions: { where: { tipus: "FINAL" }, select: { format: true, estat: true, edicioHash: true } },
      // Només cal l'edició desada si arriba un pedaç
      ...(d.edicioPedac && d.edicio === undefined ? { edicio: true } : {}),
    },
  });
  if (!actual) return errorResponse("Projecte no trobat", "NOT_FOUND", 404);
  if (d.revisio !== actual.revisio) return conflicte(actual.revisio);

  // Pedaç: es reconstrueix l'edició a partir de la desada i se'n comprova el hash
  let edicioEntrada: unknown = d.edicio;
  if (edicioEntrada === undefined && d.edicioPedac) {
    const base = (actual as { edicio?: unknown }).edicio;
    try {
      const nova = aplicaDif(base, d.edicioPedac.ops as OpDif[]);
      if (hashJson(nova) !== d.edicioPedac.hash) throw new Error("hash");
      edicioEntrada = nova;
    } catch {
      return NextResponse.json({ error: "No s'ha pogut aplicar el pedaç: cal l'edició sencera", code: "PEDAC_INVALID" }, { status: 422 });
    }
  }

  const data: Prisma.VideoProjecteUncheckedUpdateManyInput = { revisio: { increment: 1 }, editorId: session.user.id, editatAt: new Date() };
  if (d.titol !== undefined) data.titol = d.titol;
  if (d.descripcio !== undefined) data.descripcio = d.descripcio || null;

  let espaiMunicipalId = actual.espaiMunicipalId;
  let visibilitat = actual.visibilitat as VisibilitatAltaveu;
  if (d.visibilitat !== undefined && d.visibilitat !== actual.visibilitat) {
    if (!potCompartir(ctx, actual)) return errorResponse("Només el propietari pot canviar la visibilitat", "FORBIDDEN", 403);
    if (!visibilitatsPermeses(ctx, espaiMunicipalId).includes(d.visibilitat)) return errorResponse("Visibilitat no permesa", "VALIDATION_ERROR", 422);
    visibilitat = d.visibilitat;
  }

  if (d.marcaId !== undefined) {
    if (d.marcaId) {
      const m = await prisma.videoMarca.findUnique({ where: { id: d.marcaId }, select: { id: true, propietariId: true, espaiMunicipalId: true, global: true } });
      if (!m || !esVisibleMarcaPlantilla(ctx, m) || (m.espaiMunicipalId && m.espaiMunicipalId !== espaiMunicipalId)) return errorResponse("Marca no trobada", "NOT_FOUND", 404);
    }
    data.marcaId = d.marcaId;
  }

  let edicio: Edicio | null = null;
  let recursIds: string[] = [];
  let revisions: Record<string, number> = {};
  if (edicioEntrada !== undefined) {
    try {
      edicio = parseEdicioV2(edicioEntrada);
    } catch (err) {
      const issue = err instanceof z.ZodError ? err.issues[0] : null;
      return errorResponse(`L'edició no és vàlida${issue ? ` (${issue.path.join(".")}: ${issue.message})` : ""}`, "VALIDATION_ERROR", 400);
    }
    recursIds = recursosDe(edicio);
    // Recursos accessibles: els que ja són al projecte o els que l'usuari pot veure
    const enProjecte = new Set(actual.recursos.map((x) => x.recursId));
    const rows = recursIds.length
      ? await prisma.videoRecurs.findMany({
          where: { id: { in: recursIds }, OR: [{ id: { in: Array.from(enProjecte) } }, filtreRecursosVisibles(ctx)] },
          select: { id: true, tipus: true, origenInici: true, origenFi: true, fitxerOffset: true, durada: true, espaiMunicipalId: true, fitxerRevisio: true },
        })
      : [];
    const val = validaEdicio(edicio, rows as RecursValidacio[], espaiMunicipalId);
    if (!val.ok) {
      const e = val.error;
      if ("cal" in e) return NextResponse.json({ ...e, error: "Cal ampliar el tros descarregat del mitjà", code: "CAL_AMPLIAR" }, { status: 422 });
      if (e.codi === "AMBIT_INCOMPATIBLE") return NextResponse.json({ ...e, error: "No es poden barrejar mitjans de dos municipis", code: "AMBIT_INCOMPATIBLE" }, { status: 422 });
      if (e.codi === "RECURS_INEXISTENT") return NextResponse.json({ ...e, error: "Un dels mitjans no existeix o no hi tens accés", code: e.codi }, { status: 422 });
      return NextResponse.json({ ...e, error: "Un clip fa servir un mitjà d'un tipus incompatible", code: e.codi }, { status: 422 });
    }
    if (val.adoptaAmbit && val.espaiMunicipalId) {
      // Adopta l'àmbit del primer recurs municipal (§3.5, regla 3)
      espaiMunicipalId = val.espaiMunicipalId;
      if (!ctx.espais.get(espaiMunicipalId) || ctx.espais.get(espaiMunicipalId)!.nivell !== "EDIT") return errorResponse("No pots afegir mitjans d'aquest espai", "FORBIDDEN", 403);
      if (visibilitat === "ORGANITZACIO") visibilitat = "ESPAI";
    }
    revisions = revisionsRecursos(edicio, rows);
    data.edicio = edicio as unknown as Prisma.InputJsonValue;
    data.formatPrincipal = edicio.formatPrincipal;
    data.duradaSegons = duradaProjecte(edicio);
  }

  if (espaiMunicipalId !== actual.espaiMunicipalId) data.espaiMunicipalId = espaiMunicipalId;
  if (visibilitat !== actual.visibilitat) data.visibilitat = visibilitat;

  const ok = await prisma.$transaction(async (tx) => {
    const u = await tx.videoProjecte.updateMany({ where: { id: actual.id, revisio: d.revisio }, data });
    if (!u.count) return false;
    if (edicio) await sincronitzaRecursos(tx, actual.id, recursIds);
    // v3 (G2, P7): editar un projecte APROVAT el torna a ESBORRANY
    if (edicio) await reobreSiAprovat(tx, actual.id, session.user.id, d.revisio + 1, true);
    return true;
  });
  if (!ok) {
    const ara = await prisma.videoProjecte.findUnique({ where: { id: actual.id }, select: { revisio: true } });
    return conflicte(ara?.revisio ?? actual.revisio);
  }

  const exportsDesactualitzats: FormatClip[] = [];
  if (edicio) {
    for (const e of actual.exportacions) {
      if (!esFormat(e.format) || exportsDesactualitzats.includes(e.format)) continue;
      if (e.estat !== "COMPLETAT" && !exportActiu(e.estat)) continue;
      if (hashRenderV2(edicio, e.format, revisions) !== e.edicioHash) exportsDesactualitzats.push(e.format);
    }
  }

  // El desat automàtic és freqüent: s'audita el primer desat de cada sessió d'edició i els canvis de metadades
  const nouTram = !actual.editatAt || Date.now() - actual.editatAt.getTime() > AUDIT_DESAT_MS || actual.editorId !== session.user.id;
  const meta = d.titol !== undefined || d.visibilitat !== undefined || d.marcaId !== undefined || espaiMunicipalId !== actual.espaiMunicipalId;
  if (nouTram || meta) {
    await audit(
      auditAltaveuParams(session, req, {
        action: "ALTAVEU_PROJECTE_UPDATE",
        resource: "VideoProjecte",
        resourceId: actual.id,
        espaiId: espaiMunicipalId,
        details: {
          revisio: d.revisio + 1,
          edicio: !!edicio,
          titol: d.titol !== undefined,
          ...(visibilitat !== actual.visibilitat ? { visibilitat: `${actual.visibilitat}→${visibilitat}` } : {}),
          ...(espaiMunicipalId !== actual.espaiMunicipalId ? { adoptaAmbit: true } : {}),
        },
      }),
    );
  }

  const body: DesarProjecteResponse = {
    revisio: d.revisio + 1,
    duradaSegons: edicio ? duradaProjecte(edicio) : (await prisma.videoProjecte.findUnique({ where: { id: actual.id }, select: { duradaSegons: true } }))?.duradaSegons ?? 0,
    exportsDesactualitzats,
  };
  if (espaiMunicipalId !== actual.espaiMunicipalId && espaiMunicipalId) {
    const e = await prisma.espaiMunicipal.findUnique({ where: { id: espaiMunicipalId }, select: { id: true, slug: true, nom: true } });
    body.ambit = e ? { espaiId: e.id, slug: e.slug, nom: e.nom } : null;
  }
  if (visibilitat !== actual.visibilitat) body.visibilitat = visibilitat;
  return NextResponse.json(body);
}

/** DELETE /api/altaveu/projectes/[id] — propietari o `altaveu.eliminar` (global o de l'espai). */
export async function DELETE(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const { ctx, session, projecte } = r;
  if (!potEliminarProjecte(ctx, projecte)) return errorResponse("Només el propietari o qui té permís per eliminar projectes d'altri el pot eliminar", "FORBIDDEN", 403);

  const exportacions = await prisma.videoExport.findMany({ where: { projecteId: projecte.id }, select: { id: true, estat: true } });
  const actives = exportacions.filter((e) => exportActiu(e.estat));
  if (actives.length) await prisma.videoExport.updateMany({ where: { id: { in: actives.map((e) => e.id) } }, data: { estat: "CANCELLAT" } });
  for (const e of actives) abortar(e.id);
  await prisma.videoProjecte.delete({ where: { id: projecte.id } });
  await esborrarFitxersProjecte(projecte.id);
  // Els recursos queden a la biblioteca (pujades, gravacions): la retenció els purga si no es fan servir

  await audit(
    auditAltaveuParams(session, req, {
      action: "ALTAVEU_PROJECTE_DELETE",
      resource: "VideoProjecte",
      resourceId: projecte.id,
      espaiId: projecte.espaiMunicipalId,
      details: { propietariId: projecte.propietariId, exportacions: exportacions.length, propi: projecte.propietariId === session.user.id },
    }),
  );
  return new NextResponse(null, { status: 204 });
}
