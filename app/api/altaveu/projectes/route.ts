import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { FORMAT_LIST, PLANTILLA_SUBTITOLS_LIST, exportActiu, type FormatClip, type OrigenProjecteTipus, type PlantillaSubtitolsId, type VisibilitatAltaveu } from "@/lib/altaveu/base";
import { PRESET_EXPORT_IDS } from "@/lib/altaveu/cataleg";
import { edicioPerDefecte, edicioDePlantillaSistema, recursosDe, type Edicio } from "@/lib/altaveu/edicio";
import { duradaProjecte } from "@/lib/altaveu/temps";
import { ID_RE, parseAmbit, type CrearProjecteResponse, type LlistaProjectesResponse, type ProjecteResum } from "@/lib/altaveu/api";
import { comprovaAmbit, filtreProjectesVisibles, filtreRecursosVisibles, potCrear, requireAltaveuApi, visibilitatsPermeses, type ContextAltaveu } from "@/lib/altaveu/acces";
import { crearRecurs } from "@/lib/altaveu/fonts";
import { posicionsCua } from "@/lib/altaveu/cua";
import {
  PROJECTE_DETALL_INCLUDE,
  PROJECTE_RESUM_INCLUDE,
  actiusDe,
  auditAltaveuParams,
  combinaEdicions,
  contextPle,
  edicioDe,
  edicioDesDeRecursos,
  encuaExportarEnLlest,
  espaiPerSlug,
  esVisibleMarcaPlantilla,
  projecteDetall,
  projecteResum,
  resolPlantilla,
  sincronitzaRecursos,
} from "@/lib/altaveu/db";

export const dynamic = "force-dynamic";

const ORIGENS_PROJECTE: [OrigenProjecteTipus, ...OrigenProjecteTipus[]] = ["TORN", "SELECCIO", "MOMENT_IA", "CERCA", "MANUAL", "PLANTILLA", "PARLAMENT", "DRIVE", "PUJADA", "YOUTUBE", "MCP"];
const formatSchema = z.enum(FORMAT_LIST as [FormatClip, ...FormatClip[]]);
const visibilitatSchema = z.enum(["PRIVAT", "ESPAI", "ORGANITZACIO"]);
const id = z.string().regex(ID_RE);
const slug = z.string().regex(/^[a-z0-9-]{1,80}$/);
const temps = z.number().finite().min(0).max(24 * 3600);

/**
 * GET /api/altaveu/projectes?ambit=meus|compartits|organitzacio|mun:<slug>&estat=&origen=&q=&meus=1&proposta=pendents&cursor=&limit=
 * Projectes visibles per l'usuari (lib/altaveu/acces.ts). `meus=1` (extensió
 * opcional d'A) limita als propis dins d'un àmbit municipal. Sense `estat`,
 * tots els no arxivats (també els que són en revisió, G2). `proposta=pendents`:
 * només les propostes MCP pendents de revisar.
 */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const { ctx } = r;
  const sp = req.nextUrl.searchParams;

  const ambit = parseAmbit(sp.get("ambit"));
  const estat: Prisma.VideoProjecteWhereInput["estat"] = sp.get("estat") === "ARXIVAT" ? "ARXIVAT" : { not: "ARXIVAT" };
  const origen = sp.get("origen");
  const q = (sp.get("q") ?? "").trim().slice(0, 120);
  const cursor = sp.get("cursor");
  const limit = Math.min(100, Math.max(1, Number(sp.get("limit")) || 50));

  const and: Prisma.VideoProjecteWhereInput[] = [filtreProjectesVisibles(ctx), { estat }];
  if (ambit === "meus") and.push({ propietariId: ctx.userId });
  else if (ambit === "compartits") and.push({ membres: { some: { userId: ctx.userId } } });
  else if (ambit === "organitzacio") and.push({ espaiMunicipalId: null, visibilitat: "ORGANITZACIO" });
  else if (ambit?.startsWith("mun:")) {
    const espaiId = espaiPerSlug(ctx, ambit.slice(4));
    if (!espaiId) return NextResponse.json({ projectes: [], seguent: null, actius: 0 } satisfies LlistaProjectesResponse);
    and.push({ espaiMunicipalId: espaiId });
  }
  if (sp.get("meus") === "1") and.push({ propietariId: ctx.userId });
  if (origen && (ORIGENS_PROJECTE as string[]).includes(origen)) and.push({ origenTipus: origen });
  if (sp.get("proposta") === "pendents") and.push({ propostaEstat: "PENDENT" });
  if (q) and.push({ OR: [{ titol: { contains: q, mode: "insensitive" } }, { descripcio: { contains: q, mode: "insensitive" } }] });

  const rows = await prisma.videoProjecte.findMany({
    where: { AND: and },
    include: PROJECTE_RESUM_INCLUDE,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(cursor && ID_RE.test(cursor) ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const posicions = await posicionsCua().catch(() => new Map<string, number>());
  const pagina = rows.slice(0, limit);
  // Rendiment: l'edició (JSON gran, validació zod) només cal per saber si la darrera
  // exportació ha quedat desactualitzada, i això només s'avalua si està completada o activa
  const calEdicio = (row: (typeof pagina)[number]) => {
    const d = row.exportacions[0];
    return !!d && (d.estat === "COMPLETAT" || exportActiu(d.estat));
  };
  const projectes = pagina.map((row) => projecteResum(row, ctx, posicions, calEdicio(row) ? { edicio: edicioDe(row.edicio) } : {}));
  const body: LlistaProjectesResponse = {
    projectes,
    seguent: rows.length > limit ? pagina[pagina.length - 1].id : null,
    actius: projectes.reduce((s, p) => s + actiusDe(p), 0),
  };
  return NextResponse.json(body);
}

const tornSchema = z.object({ slug, pleId: id, inici: temps, fi: temps, regidorId: id.nullable().optional(), ref: z.string().max(120).optional() });

const crearSchema = z.object({
  titol: z.string().trim().max(200).optional(),
  espaiSlug: slug.optional(),
  visibilitat: visibilitatSchema.optional(),
  plantillaId: id.optional(),
  marcaId: id.optional(),
  formatPrincipal: formatSchema.optional(),
  des: z
    .union([
      z.object({ recursos: z.array(id).min(1).max(50) }),
      z.object({
        pleMunicipal: z.object({
          slug,
          pleId: id,
          inici: temps,
          fi: temps,
          origen: z.object({ tipus: z.enum(ORIGENS_PROJECTE), ref: z.string().max(120).optional() }),
          regidorId: id.nullable().optional(),
        }),
        ganxo: z.string().trim().max(200).optional(),
        plantillaSubtitols: z.enum(PLANTILLA_SUBTITOLS_LIST as [string, ...string[]]).optional(),
      }),
      z.object({ torns: z.array(tornSchema).min(1).max(20), mode: z.enum(["un-per-torn", "un-sol-projecte", "replica-dividida"]) }),
    ])
    .optional(),
  exportar: z.array(z.object({ format: formatSchema, preset: z.enum(PRESET_EXPORT_IDS) })).max(8).optional(),
});

type CrearInput = z.infer<typeof crearSchema>;

class ErrorCreacio extends Error {
  constructor(message: string, readonly status: number, readonly codi: string, readonly extra: Record<string, unknown> = {}) {
    super(message);
  }
}

/** Error de crearRecurs (D): NotImplemented → 501; un `status` explícit es respecta. */
function errorDeRecurs(err: unknown): ErrorCreacio {
  const e = err as { message?: string; status?: number; codi?: string };
  if (typeof e?.message === "string" && e.message.startsWith("NotImplemented")) return new ErrorCreacio("La importació d'aquest origen encara no està disponible", 501, "NOT_IMPLEMENTED");
  if (typeof e?.status === "number") return new ErrorCreacio(e.message || "No s'ha pogut crear el mitjà", e.status, e.codi || "RECURS_ERROR");
  return new ErrorCreacio(e?.message || "No s'ha pogut crear el mitjà", 400, "RECURS_ERROR");
}

interface Pla {
  titol: string;
  edicio: Edicio;
  origenTipus: OrigenProjecteTipus;
  origenRef?: string | null;
  pleId?: string | null;
  regidorId?: string | null;
  espaiMunicipalId: string | null;
}

/** Un tros de ple: crea (o reutilitza) el recurs i construeix l'edició amb subtítols i rètols. */
async function plaPle(
  ctx: ContextAltaveu,
  t: { slug: string; pleId: string; inici: number; fi: number; regidorId?: string | null },
  format: FormatClip,
  extra: { ganxo?: string; plantilla?: string },
): Promise<{ edicio: Edicio; recursId: string; espaiId: string; titolPle: string | null; regidor: string | null; inici: number; fi: number }> {
  const espaiId = espaiPerSlug(ctx, t.slug);
  if (!espaiId || !potCrear(ctx, espaiId)) throw new ErrorCreacio("Ple no trobat", 404, "NOT_FOUND");
  if (t.fi - t.inici < 1) throw new ErrorCreacio("El tall és massa curt", 422, "INVALID_INTERVAL");
  let recursId: string;
  try {
    const { recurs } = await crearRecurs(ctx, { tipus: "PLE_MUNICIPAL", slug: t.slug, pleId: t.pleId, inici: t.inici, fi: t.fi }, { espaiSlug: t.slug });
    recursId = recurs.id;
  } catch (err) {
    throw errorDeRecurs(err);
  }
  const c = await contextPle(espaiId, t.pleId, t.inici - 1, t.fi + 1);
  if (!c.ple) throw new ErrorCreacio("Ple no trobat", 404, "NOT_FOUND");
  const edicio = edicioPerDefecte({
    tipus: "ple",
    recursId,
    inici: t.inici,
    fi: t.fi,
    format,
    plantilla: extra.plantilla as PlantillaSubtitolsId | undefined,
    segments: c.segments,
    regidors: c.regidors,
    ganxo: extra.ganxo || undefined,
  });
  const regidor = t.regidorId ? c.regidors.find((x) => x.id === t.regidorId)?.nom ?? null : null;
  return { edicio, recursId, espaiId, titolPle: c.ple.titol, regidor, inici: t.inici, fi: t.fi };
}

function titolPle(regidor: string | null, titolPle: string | null, ganxo?: string): string {
  if (ganxo) return regidor ? `${regidor}: «${ganxo}»` : ganxo;
  if (regidor) return `${regidor} · ${titolPle ?? "ple"}`;
  return titolPle ? `Tall de ${titolPle}` : "Projecte sense títol";
}

/** Plans dels projectes a crear segons `des` (un o més: mode «un-per-torn»). */
async function plans(ctx: ContextAltaveu, d: CrearInput, espaiId: string | null, format: FormatClip): Promise<Pla[]> {
  const des = d.des;
  const plantilla = d.plantillaId ? await resolPlantilla(ctx, d.plantillaId, format) : null;
  if (d.plantillaId && !plantilla) throw new ErrorCreacio("Plantilla no trobada", 404, "NOT_FOUND");
  if (plantilla?.espaiMunicipalId && espaiId && plantilla.espaiMunicipalId !== espaiId) {
    throw new ErrorCreacio("La plantilla és d'un altre espai", 422, "AMBIT_INCOMPATIBLE", { codi: "AMBIT_INCOMPATIBLE" });
  }
  const ambitPlantilla = plantilla?.espaiMunicipalId ?? null;

  if (!des) {
    return [{ titol: d.titol || "Projecte sense títol", edicio: plantilla ? edicioPerDefecte({ tipus: "plantilla", plantilla: plantilla.edicio, ranures: {} }) : edicioPerDefecte({ tipus: "buit", format }), origenTipus: plantilla ? "PLANTILLA" : "MANUAL", espaiMunicipalId: espaiId ?? ambitPlantilla }];
  }

  if ("recursos" in des) {
    const recursos = await prisma.videoRecurs.findMany({ where: { AND: [filtreRecursosVisibles(ctx), { id: { in: des.recursos } }] } });
    if (recursos.length !== new Set(des.recursos).size) throw new ErrorCreacio("Mitjà no trobat", 404, "NOT_FOUND");
    const ordenats = des.recursos.map((rid) => recursos.find((x) => x.id === rid)!).filter(Boolean);
    const amb = comprovaAmbit(espaiId ?? ambitPlantilla, ordenats.map((x) => x.espaiMunicipalId));
    if (!amb.ok) throw new ErrorCreacio("No es poden barrejar mitjans de dos municipis", 422, "AMBIT_INCOMPATIBLE", { ...amb.error });
    if (amb.espaiMunicipalId && !potCrear(ctx, amb.espaiMunicipalId)) throw new ErrorCreacio("No pots crear projectes en aquest espai", 403, "FORBIDDEN");
    const origen = ordenats[0]?.origenTipus;
    const origenTipus: OrigenProjecteTipus = plantilla ? "PLANTILLA" : origen === "DRIVE" ? "DRIVE" : origen === "YOUTUBE" ? "YOUTUBE" : origen === "PLE_PARLAMENT" ? "PARLAMENT" : origen === "PUJADA" ? "PUJADA" : "MANUAL";
    return [{ titol: d.titol || ordenats[0]?.nom || "Projecte sense títol", edicio: edicioDesDeRecursos(ordenats, format, plantilla?.edicio), origenTipus, espaiMunicipalId: amb.espaiMunicipalId }];
  }

  if ("pleMunicipal" in des) {
    const p = des.pleMunicipal;
    if (espaiId && espaiPerSlug(ctx, p.slug) !== espaiId) throw new ErrorCreacio("No es poden barrejar mitjans de dos municipis", 422, "AMBIT_INCOMPATIBLE", { codi: "AMBIT_INCOMPATIBLE" });
    const x = await plaPle(ctx, p, format, { ganxo: des.ganxo, plantilla: des.plantillaSubtitols });
    return [{ titol: d.titol || titolPle(x.regidor, x.titolPle, des.ganxo), edicio: x.edicio, origenTipus: p.origen.tipus, origenRef: p.origen.ref ?? null, pleId: p.pleId, regidorId: p.regidorId ?? null, espaiMunicipalId: x.espaiId }];
  }

  // Torns
  const slugs = new Set(des.torns.map((t) => t.slug));
  if (slugs.size > 1 || (espaiId && espaiPerSlug(ctx, des.torns[0].slug) !== espaiId)) {
    throw new ErrorCreacio("No es poden barrejar mitjans de dos municipis", 422, "AMBIT_INCOMPATIBLE", { codi: "AMBIT_INCOMPATIBLE" });
  }
  const trossos = [];
  for (const t of des.torns) trossos.push({ t, x: await plaPle(ctx, t, format, {}) });
  const espai = trossos[0].x.espaiId;
  if (des.mode === "un-per-torn") {
    return trossos.map(({ t, x }) => ({ titol: titolPle(x.regidor, x.titolPle), edicio: x.edicio, origenTipus: "TORN", origenRef: t.ref ?? null, pleId: t.pleId, regidorId: t.regidorId ?? null, espaiMunicipalId: espai }));
  }
  if (des.mode === "replica-dividida") {
    if (trossos.length !== 2) throw new ErrorCreacio("La rèplica en pantalla dividida necessita dos torns", 422, "VALIDATION_ERROR");
    const [a, b] = trossos.map(({ x }) => x);
    const edicio = edicioPerDefecte({
      tipus: "plantilla",
      plantilla: edicioDePlantillaSistema("replica-dividida", format),
      ranures: { intervencio: { recursId: a.recursId, entrada: a.inici, sortida: a.fi }, replica: { recursId: b.recursId, entrada: b.inici, sortida: b.fi } },
    });
    const noms = [a.regidor, b.regidor].filter(Boolean).join(" i ");
    return [{ titol: d.titol || (noms ? `Rèplica: ${noms}` : "Rèplica"), edicio, origenTipus: "TORN", pleId: des.torns[0].pleId, regidorId: des.torns[0].regidorId ?? null, espaiMunicipalId: espai }];
  }
  const edicio = combinaEdicions(trossos.map(({ x }) => x.edicio));
  const plens = new Set(des.torns.map((t) => t.pleId));
  return [{ titol: d.titol || `Compilat de ${trossos.length} intervencions`, edicio, origenTipus: "SELECCIO", pleId: plens.size === 1 ? des.torns[0].pleId : null, espaiMunicipalId: espai }];
}

/** POST /api/altaveu/projectes — crea un projecte (buit, des de plantilla, de recursos o de trossos de ple). */
export async function POST(req: NextRequest) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const { ctx, session } = r;
  const parsed = crearSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const format: FormatClip = d.formatPrincipal ?? "9:16";

  let espaiId: string | null = null;
  if (d.espaiSlug) {
    espaiId = espaiPerSlug(ctx, d.espaiSlug);
    if (!espaiId) return errorResponse("Espai no trobat", "NOT_FOUND", 404);
  }
  // Amb `espaiSlug` explícit, cal poder-hi crear; sense, es decideix per l'àmbit final (plans)
  if (espaiId && !potCrear(ctx, espaiId)) return errorResponse("No pots crear projectes en aquest espai", "FORBIDDEN", 403);

  let marcaId: string | null = null;
  if (d.marcaId) {
    const m = await prisma.videoMarca.findUnique({ where: { id: d.marcaId }, select: { id: true, propietariId: true, espaiMunicipalId: true, global: true } });
    if (!m || !esVisibleMarcaPlantilla(ctx, m)) return errorResponse("Marca no trobada", "NOT_FOUND", 404);
    marcaId = m.id;
  }

  let llista: Pla[];
  try {
    llista = await plans(ctx, d, espaiId, format);
  } catch (err) {
    if (err instanceof ErrorCreacio) return NextResponse.json({ error: err.message, code: err.codi, ...err.extra }, { status: err.status });
    throw err;
  }

  const creats: string[] = [];
  for (const pla of llista) {
    if (!potCrear(ctx, pla.espaiMunicipalId)) return errorResponse("No pots crear projectes en aquest espai", "FORBIDDEN", 403);
    const permeses = visibilitatsPermeses(ctx, pla.espaiMunicipalId);
    const visibilitat: VisibilitatAltaveu = d.visibilitat && permeses.includes(d.visibilitat) ? d.visibilitat : pla.espaiMunicipalId ? "ESPAI" : "PRIVAT";
    if (d.visibilitat && !permeses.includes(d.visibilitat)) return errorResponse("Visibilitat no permesa", "VALIDATION_ERROR", 422);
    const recursIds = recursosDe(pla.edicio);
    const p = await prisma.$transaction(async (tx) => {
      const nou = await tx.videoProjecte.create({
        data: {
          titol: pla.titol.slice(0, 200),
          propietariId: session.user.id,
          espaiMunicipalId: pla.espaiMunicipalId,
          visibilitat,
          origenTipus: pla.origenTipus,
          origenRef: pla.origenRef ?? null,
          pleId: pla.pleId ?? null,
          regidorId: pla.regidorId ?? null,
          edicio: pla.edicio as unknown as Prisma.InputJsonValue,
          formatPrincipal: pla.edicio.formatPrincipal,
          duradaSegons: duradaProjecte(pla.edicio),
          marcaId,
          plantillaId: d.plantillaId ?? null,
          exportarEnLlest: (d.exportar ?? []) as unknown as Prisma.InputJsonValue,
          editorId: session.user.id,
          editatAt: new Date(),
        },
        select: { id: true },
      });
      await sincronitzaRecursos(tx, nou.id, recursIds);
      return nou;
    });
    creats.push(p.id);
    if (d.exportar?.length) await encuaExportarEnLlest(p.id).catch(() => null);
    await audit(
      auditAltaveuParams(session, req, {
        action: "ALTAVEU_PROJECTE_CREATE",
        resource: "VideoProjecte",
        resourceId: p.id,
        espaiId: pla.espaiMunicipalId,
        details: { origen: pla.origenTipus, visibilitat, recursos: recursIds.length, exportar: d.exportar?.length ?? 0, plantilla: !!d.plantillaId },
      }),
    );
  }

  const primer = await prisma.videoProjecte.findUniqueOrThrow({ where: { id: creats[0] }, include: PROJECTE_DETALL_INCLUDE });
  const body: CrearProjecteResponse = { projecte: await projecteDetall(primer, ctx, "EDIT") };
  if (creats.length > 1) {
    const posicions = await posicionsCua().catch(() => new Map<string, number>());
    const altres = await prisma.videoProjecte.findMany({ where: { id: { in: creats.slice(1) } }, include: PROJECTE_RESUM_INCLUDE, orderBy: { createdAt: "asc" } });
    body.altres = altres.map((row): ProjecteResum => projecteResum(row, ctx, posicions));
  }
  return NextResponse.json(body, { status: 201 });
}
