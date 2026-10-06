import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { asseguraCataleg, fontsHtml } from "@/lib/diputacions/cataleg";
import { categoriesDe, getConfig, usAvui } from "@/lib/diputacions/config";
import { DATASET_INFO, SYNC_DATASETS } from "@/lib/diputacions/sync-job";
import { TIPUS_TASCA_INFO, tascaEnCurs } from "@/lib/diputacions/tasques";
import { estadistiquesIndex } from "@/lib/diputacions/cerca-index";
import { esPreferenciaIA, opcionsIA, resolProveidor } from "@/lib/runpod-llm";
import { getEmbeddingProvider } from "@/lib/embeddings";

/**
 * GET /api/institucions/configuracio — estat complet per a la pàgina de
 * configuració: institucions (actives o no) amb la salut de cada font, tasca
 * en curs i recents, consum diari, proveïdors d'IA i estat de l'índex.
 */
export async function GET() {
  const perm = await checkPermission("institucions.configuracio", "EDIT");
  if (!perm.ok) return perm.response;

  await asseguraCataleg();
  const [config, institucions, fonts, tasques, enCurs, usIa, usEmb, index, ultimsErrors] = await Promise.all([
    getConfig(),
    prisma.diputacio.findMany({
      orderBy: [{ ordre: "asc" }, { nom: "asc" }],
      select: {
        id: true, slug: true, nom: true, tipus: true, actiu: true, provincia: true, codiEns: true, config: true,
        _count: { select: { licitacions: true, subvencions: true, convenis: true, actes: true, retribucions: true, agenda: true, pressupostos: true, alertes: true } },
      },
    }),
    prisma.institucioFontEstat.findMany(),
    prisma.institucionsTasca.findMany({ orderBy: { startedAt: "desc" }, take: 15 }),
    tascaEnCurs(),
    usAvui("IA"),
    usAvui("EMBEDDINGS"),
    estadistiquesIndex().catch(() => ({ disponible: false, documents: null, vectors: false, embeddingsDesats: 0 })),
    prisma.diputacioSyncLog.findMany({ where: { status: "ERROR" }, orderBy: { startedAt: "desc" }, take: 20, include: { diputacio: { select: { nom: true, slug: true } } } }),
  ]);
  const perInst = new Map<string, typeof fonts>();
  for (const f of fonts) perInst.set(f.diputacioId, [...(perInst.get(f.diputacioId) ?? []), f]);
  const [pendentsIa, actesSenseText, alertesSenseRedaccio] = await Promise.all([
    prisma.diputacioActa.count({ where: { textExtret: { not: null }, iaAt: null } }),
    prisma.diputacioActa.count({ where: { textExtret: null, textError: null } }),
    prisma.institucioAlerta.count({ where: { redaccioIa: null, severitat: { in: ["ALTA", "MITJANA"] }, estat: { not: "DESCARTADA" }, regla: { not: "ACTA_IA" } } }),
  ]);

  return NextResponse.json({
    config: { ...config, categoriesTematiques: categoriesDe(config) },
    institucions: institucions.map((i) => ({
      ...i,
      fontsHtml: fontsHtml(i.slug, i.config),
      fonts: perInst.get(i.id) ?? [],
    })),
    datasets: SYNC_DATASETS.map((d) => ({ id: d, ...DATASET_INFO[d] })),
    tasques,
    enCurs,
    tipusTasca: TIPUS_TASCA_INFO,
    us: { ia: usIa, embeddings: usEmb },
    pendents: { actesPerAnalitzar: pendentsIa, actesSenseText, alertesSenseRedaccio },
    ia: { opcions: opcionsIA(), efectiu: resolProveidor(config.iaProveidor, "DECRETS"), embeddings: getEmbeddingProvider() },
    index,
    ultimsErrors,
  });
}

/**
 * PUT /api/institucions/configuracio — desa la configuració global i/o
 * activa/desactiva institucions. Body: { config?: {...}, actives?: {slug: bool} }
 */
export async function PUT(req: NextRequest) {
  const perm = await checkPermission("institucions.configuracio", "EDIT");
  if (!perm.ok) return perm.response;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return errorResponse("Cos de la petició invàlid", "VALIDATION_ERROR", 400);

  const canvis: Record<string, unknown> = {};
  const c = (body as { config?: Record<string, unknown> }).config;
  if (c && typeof c === "object") {
    const data: Prisma.InstitucionsConfigUpdateInput = {};
    if (c.iaProveidor !== undefined) {
      if (!esPreferenciaIA(c.iaProveidor)) return errorResponse("Proveïdor d'IA desconegut", "VALIDATION_ERROR", 400);
      data.iaProveidor = c.iaProveidor;
    }
    const enter = (k: string, min: number, max: number) => {
      const v = c[k];
      if (v === undefined) return undefined;
      const n = Number(v);
      if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${k} ha de ser un enter entre ${min} i ${max}`);
      return n;
    };
    try {
      const a = enter("limitIaDiari", 0, 100_000);
      if (a !== undefined) data.limitIaDiari = a;
      const b = enter("limitEmbeddingsDiari", 0, 2_000_000);
      if (b !== undefined) data.limitEmbeddingsDiari = b;
      const m = enter("llindarMenor", 1000, 1_000_000);
      if (m !== undefined) data.llindarMenor = m;
      const o = enter("llindarMenorObres", 1000, 1_000_000);
      if (o !== undefined) data.llindarMenorObres = o;
    } catch (err) {
      return errorResponse((err as Error).message, "VALIDATION_ERROR", 400);
    }
    if (typeof c.autoAnalisi === "boolean") data.autoAnalisi = c.autoAnalisi;
    if (c.categoriesTematiques !== undefined) {
      if (!Array.isArray(c.categoriesTematiques) || c.categoriesTematiques.length > 40) return errorResponse("Categories invàlides", "VALIDATION_ERROR", 400);
      const cats = (c.categoriesTematiques as unknown[]).map((x) => x as { id?: unknown; label?: unknown; paraules?: unknown });
      const net = cats
        .filter((x) => typeof x.id === "string" && typeof x.label === "string" && Array.isArray(x.paraules))
        .map((x) => ({ id: String(x.id).slice(0, 60), label: String(x.label).slice(0, 120), paraules: (x.paraules as unknown[]).map((p) => String(p).trim().slice(0, 120)).filter(Boolean).slice(0, 60) }));
      data.categoriesTematiques = net as Prisma.InputJsonValue;
    }
    data.updatedById = perm.session.user.id;
    await prisma.institucionsConfig.upsert({ where: { id: "global" }, create: { id: "global" }, update: {} });
    await prisma.institucionsConfig.update({ where: { id: "global" }, data });
    canvis.config = Object.keys(data).filter((k) => k !== "updatedById");
  }
  const actives = (body as { actives?: Record<string, unknown> }).actives;
  if (actives && typeof actives === "object") {
    const fets: string[] = [];
    for (const [slug, v] of Object.entries(actives).slice(0, 100)) {
      if (typeof v !== "boolean") continue;
      const r = await prisma.diputacio.updateMany({ where: { slug }, data: { actiu: v } });
      if (r.count) fets.push(`${slug}=${v}`);
    }
    canvis.actives = fets;
  }

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "INSTITUCIONS_CONFIG_UPDATE",
    resource: "InstitucionsConfig",
    resourceId: "global",
    details: canvis,
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true, canvis });
}
