import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { ID_RE } from "@/lib/altaveu/api";
import { accioAprovacioSchema, type AccioAprovacio, type AprovacioResum } from "@/lib/altaveu/api-v3";
import { potAprovar, requireProjecte, type ContextAltaveu, type NivellAltaveu, type ProjecteAmbAcces } from "@/lib/altaveu/acces";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { ETIQUETA_ESTAT, validaAccioAprovacio } from "@/lib/altaveu/colaboracio/regles";
import { configuracioDe, contextAltaveuUsuari, nomsUsuaris, notificaProjecte } from "@/lib/altaveu/colaboracio/servidor";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

async function resum(projecte: ProjecteAmbAcces, ctx: ContextAltaveu): Promise<AprovacioResum> {
  const [p, historial, config] = await Promise.all([
    prisma.videoProjecte.findUnique({ where: { id: projecte.id }, select: { estat: true, aprovatPerId: true, aprovatAt: true, aprovatRevisio: true } }),
    prisma.videoAprovacio.findMany({ where: { projecteId: projecte.id }, orderBy: { createdAt: "desc" }, take: 100 }),
    configuracioDe(projecte.espaiMunicipalId),
  ]);
  const noms = await nomsUsuaris([p?.aprovatPerId, ...historial.map((h) => h.autorId)]);
  const u = (id: string | null | undefined) => (id ? { id, name: noms.get(id) ?? "" } : null);
  return {
    estat: p?.estat ?? "ESBORRANY",
    aprovatPer: p?.estat === "APROVAT" ? u(p.aprovatPerId) : null,
    aprovatAt: p?.estat === "APROVAT" ? p.aprovatAt?.toISOString() ?? null : null,
    aprovatRevisio: p?.estat === "APROVAT" ? p.aprovatRevisio ?? null : null,
    historial: historial.map((h) => ({ id: h.id, accio: h.accio as AccioAprovacio, estat: h.estat, autor: u(h.autorId), comentari: h.comentari, revisio: h.revisio, createdAt: h.createdAt.toISOString() })),
    potAprovar: potAprovar(ctx, projecte),
    exigida: config.exigirAprovacio,
  };
}

/** GET /api/altaveu/projectes/[id]/aprovacio — estat, historial i si cal aprovació per exportar. */
export async function GET(_req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  return NextResponse.json(await resum(r.projecte, r.ctx));
}

const postSchema = accioAprovacioSchema.extend({
  /** ENVIA: persones concretes a qui es demana la revisió (han de poder aprovar el projecte) */
  revisors: z.array(z.string().regex(ID_RE)).max(10).optional(),
});

const ERRORS: Record<string, [string, string, number]> = {
  TRANSICIO: ["Aquesta acció no és possible en l'estat actual del projecte", "CONFLICT", 409],
  PERMIS: ["No tens permís per fer aquesta acció", "FORBIDDEN", 403],
  COMENTARI: ["Explica quins canvis cal fer", "VALIDATION_ERROR", 422],
  REVISIO: ["El projecte ha canviat des que l'has obert: torna'l a revisar", "CONFLICT", 409],
};

/**
 * POST /api/altaveu/projectes/[id]/aprovacio { accio, comentari?, revisio, revisors? }
 * ESBORRANY → EN_REVISIO → APROVAT | CANVIS_DEMANATS. Queda a l'historial
 * (VideoAprovacio) i a l'auditoria; notifica els revisors o l'autor.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const { ctx, session, projecte, nivell } = r;
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const p = await prisma.videoProjecte.findUnique({ where: { id: projecte.id }, select: { estat: true, revisio: true, titol: true, propietariId: true, editorId: true, espaiMunicipal: { select: { slug: true } } } });
  if (!p) return errorResponse("Projecte no trobat", "NOT_FOUND", 404);
  const v = validaAccioAprovacio(d.accio, p, { nivell: nivell as NivellAltaveu, potAprovar: potAprovar(ctx, projecte) }, d);
  if (!v.ok) {
    const [msg, code, status] = ERRORS[v.error];
    return errorResponse(msg, code, status);
  }

  // Revisors: només qui veu el projecte i hi pot aprovar
  const revisors: string[] = [];
  if (d.accio === "ENVIA" && d.revisors?.length) {
    for (const uid of Array.from(new Set(d.revisors))) {
      const c = await contextAltaveuUsuari(uid);
      if (c && potAprovar(c, projecte)) revisors.push(uid);
    }
  }

  const ara = new Date();
  const comentari = d.comentari?.trim() || null;
  const ok = await prisma.$transaction(async (tx) => {
    // Concurrència: l'estat i la revisió no han de canviar entremig
    const u = await tx.videoProjecte.updateMany({
      where: { id: projecte.id, estat: p.estat, revisio: p.revisio },
      data: {
        estat: v.estat,
        ...(d.accio === "APROVA" ? { aprovatPerId: ctx.userId, aprovatAt: ara, aprovatRevisio: p.revisio } : {}),
        ...(d.accio === "REOBRE" || d.accio === "DEMANA_CANVIS" ? { aprovatPerId: null, aprovatAt: null, aprovatRevisio: null } : {}),
      },
    });
    if (!u.count) return false;
    await tx.videoAprovacio.create({ data: { projecteId: projecte.id, accio: d.accio, estat: v.estat, autorId: ctx.userId, comentari: [comentari, revisors.length ? `Revisors: ${revisors.length}` : null].filter(Boolean).join(" · ") || null, revisio: p.revisio } });
    return true;
  });
  if (!ok) return errorResponse("El projecte ha canviat mentrestant: torna-ho a provar", "CONFLICT", 409);

  // Comentari de l'acció també com a fil (perquè es pugui respondre al panell de comentaris)
  if (comentari && (d.accio === "DEMANA_CANVIS" || d.accio === "APROVA")) {
    await prisma.videoComentari.create({ data: { projecteId: projecte.id, autorId: ctx.userId, t: 0, text: `${d.accio === "APROVA" ? "Aprovat" : "Canvis demanats"}: ${comentari}`.slice(0, 4000) } });
  }

  const nom = session.user.name || "Algú";
  const titol = p.titol || "projecte";
  const ref = { ...projecte, espaiMunicipal: p.espaiMunicipal };
  if (d.accio === "ENVIA" && revisors.length) {
    await notificaProjecte(ref, revisors, { titol: `${nom} et demana que revisis «${titol}»`, cos: comentari, actorId: ctx.userId });
  } else if (d.accio === "APROVA" || d.accio === "DEMANA_CANVIS") {
    const enviador = await prisma.videoAprovacio.findFirst({ where: { projecteId: projecte.id, accio: "ENVIA" }, orderBy: { createdAt: "desc" }, select: { autorId: true } });
    const dest = [enviador?.autorId, p.propietariId].filter((x): x is string => !!x);
    await notificaProjecte(ref, dest, { titol: `«${titol}»: ${ETIQUETA_ESTAT[v.estat].toLowerCase()} per ${nom}`, cos: comentari, actorId: ctx.userId });
  }

  await audit(
    auditAltaveuParams(session, req, {
      action: "ALTAVEU_APROVACIO",
      resource: "VideoProjecte",
      resourceId: projecte.id,
      espaiId: projecte.espaiMunicipalId,
      details: { accio: d.accio, de: p.estat, a: v.estat, revisio: p.revisio, revisors: revisors.length, comentari: !!comentari },
    }),
  );
  return NextResponse.json(await resum(projecte, ctx));
}
