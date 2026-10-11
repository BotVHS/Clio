import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, type AuditAction } from "@/lib/audit-logger";
import { ID_RE, parseAmbit, type CrearRecursResponse, type LlistaRecursosResponse } from "@/lib/altaveu/api";
import { filtreRecursosVisibles, requireAltaveuApi, requireProjecte } from "@/lib/altaveu/acces";
import { posicionsCua } from "@/lib/altaveu/cua";
import { crearRecurs, respostaErrorFont, sembraBiblioteca } from "@/lib/altaveu/fonts";
import { RECURS_INCLUDE, auditAltaveuParams, espaiPerSlug, recursDetall, recursResum } from "@/lib/altaveu/db";

export const dynamic = "force-dynamic";

const TIPUS = ["VIDEO", "AUDIO", "IMATGE"] as const;
const ORIGENS = ["PLE_MUNICIPAL", "PLE_PARLAMENT", "DRIVE", "PUJADA", "YOUTUBE", "GRAVACIO", "BIBLIOTECA", "DERIVAT"] as const;
const ESTATS = { actius: ["PENDENT", "DESCARREGANT", "PREPARANT", "AMPLIANT"], llestos: ["LLEST"], errors: ["ERROR", "CANCELLAT"], arxivats: ["ARXIVAT"] } as const;

/**
 * GET /api/altaveu/recursos?ambit=&tipus=&origen=&estat=&us=&q=&pleId=&cursor=&limit=
 * Biblioteca de mitjans de l'usuari (recursos visibles per ells mateixos, §3.4).
 * Amb `projecte=<id>`: els mitjans d'aquell projecte (accés pel projecte; URLs amb ?projecte=).
 * `origen=BIBLIOTECA` sembra (un cop) els sons i les formes lliures de drets.
 * `us=lliures|usats` filtra per ús en projectes.
 */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const { ctx } = r;
  const sp = req.nextUrl.searchParams;
  const projecteId = sp.get("projecte");
  if (projecteId) {
    const g = await requireProjecte(projecteId, "VIEW");
    if (!g.ok) return g.response;
    const rows = await prisma.videoRecurs.findMany({ where: { projectes: { some: { projecteId } } }, include: RECURS_INCLUDE, orderBy: { createdAt: "asc" }, take: 500 });
    const posicions = await posicionsCua();
    return NextResponse.json({ recursos: rows.map((x) => recursResum(x, posicions, { projecteId })), seguent: null } satisfies LlistaRecursosResponse);
  }
  const limit = Math.min(100, Math.max(1, Number(sp.get("limit")) || 48));
  const cursor = sp.get("cursor");
  const q = (sp.get("q") ?? "").trim().slice(0, 120);
  const and: Prisma.VideoRecursWhereInput[] = [filtreRecursosVisibles(ctx)];

  const ambit = parseAmbit(sp.get("ambit"));
  if (ambit === "meus") and.push({ propietariId: ctx.userId });
  else if (ambit === "organitzacio") and.push({ espaiMunicipalId: null, visibilitat: "ORGANITZACIO" });
  else if (ambit?.startsWith("mun:")) {
    const espaiId = espaiPerSlug(ctx, ambit.slice(4));
    if (!espaiId) return NextResponse.json({ recursos: [], seguent: null } satisfies LlistaRecursosResponse);
    // Dins d'un àmbit municipal també es mostren els recursos sense àmbit (Parlament, biblioteca, pujades pròpies)
    and.push({ OR: [{ espaiMunicipalId: espaiId }, { espaiMunicipalId: null }] });
  }
  const tipus = sp.get("tipus");
  if (tipus && (TIPUS as readonly string[]).includes(tipus)) and.push({ tipus });
  const origen = sp.get("origen");
  if (origen && (ORIGENS as readonly string[]).includes(origen)) {
    and.push({ origenTipus: origen });
    if (origen === "BIBLIOTECA") await sembraBiblioteca().catch(() => null);
  } else {
    // La biblioteca lliure de drets té la seva pestanya: no omple la llista general
    and.push({ origenTipus: { not: "BIBLIOTECA" } });
  }
  const estat = sp.get("estat") as keyof typeof ESTATS | null;
  if (estat && estat in ESTATS) and.push({ estat: { in: [...ESTATS[estat]] } });
  else and.push({ estat: { not: "ARXIVAT" } });
  const us = sp.get("us");
  if (us === "lliures") and.push({ projectes: { none: {} } });
  else if (us === "usats") and.push({ projectes: { some: {} } });
  const pleId = sp.get("pleId");
  if (pleId && ID_RE.test(pleId)) and.push({ pleId });
  if (q) and.push({ nom: { contains: q, mode: "insensitive" } });

  const rows = await prisma.videoRecurs.findMany({
    where: { AND: and },
    include: RECURS_INCLUDE,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(cursor && ID_RE.test(cursor) ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const posicions = await posicionsCua();
  const pagina = rows.slice(0, limit);
  return NextResponse.json({
    recursos: pagina.map((x) => recursResum(x, posicions)),
    seguent: rows.length > limit ? pagina[pagina.length - 1].id : null,
  } satisfies LlistaRecursosResponse);
}

const temps = z.number().finite().min(0).max(24 * 3600);
const slug = z.string().regex(/^[a-z0-9-]{1,80}$/);
const crearSchema = z.object({
  origen: z.discriminatedUnion("tipus", [
    z.object({ tipus: z.literal("PLE_MUNICIPAL"), slug, pleId: z.string().regex(ID_RE), inici: temps, fi: temps }),
    z.object({ tipus: z.literal("PLE_PARLAMENT"), slug, videoId: z.string().regex(ID_RE), inici: temps, fi: temps }),
    z.object({ tipus: z.literal("DRIVE"), nodeId: z.string().regex(ID_RE) }),
    z.object({ tipus: z.literal("YOUTUBE"), url: z.string().trim().min(5).max(500), inici: temps.optional(), fi: temps.optional() }),
    z.object({ tipus: z.literal("BIBLIOTECA"), clau: z.string().regex(/^[a-z0-9-]{1,60}$/) }),
  ]),
  espaiSlug: slug.optional(),
  projecteId: z.string().regex(ID_RE).optional(),
  nom: z.string().trim().max(200).optional(),
});

/** POST /api/altaveu/recursos — crea (o reutilitza/amplia) un recurs i n'encua la preparació. */
export async function POST(req: NextRequest) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const parsed = crearSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  try {
    const { recurs, reutilitzat } = await crearRecurs(r.ctx, d.origen, { espaiSlug: d.espaiSlug, projecteId: d.projecteId, nom: d.nom });
    const row = await prisma.videoRecurs.findUniqueOrThrow({ where: { id: recurs.id }, include: RECURS_INCLUDE });
    if (!reutilitzat) {
      await audit(
        auditAltaveuParams(r.session, req, {
          action: "ALTAVEU_RECURS_CREATE" as AuditAction,
          resource: "VideoRecurs",
          resourceId: recurs.id,
          espaiId: recurs.espaiMunicipalId,
          details: { origen: d.origen.tipus, origenRef: recurs.origenRef, inici: recurs.origenInici, fi: recurs.origenFi, projecteId: d.projecteId ?? null },
        }),
      );
    }
    const body: CrearRecursResponse = { recurs: recursDetall(row, await posicionsCua(), { projecteId: d.projecteId }), ...(reutilitzat ? { reutilitzat: true } : {}) };
    return NextResponse.json(body, { status: reutilitzat ? 200 : 201 });
  } catch (err) {
    const resp = respostaErrorFont(err);
    if (resp) return resp;
    throw err;
  }
}
