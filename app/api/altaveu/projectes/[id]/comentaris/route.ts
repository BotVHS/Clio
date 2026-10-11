import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { ID_RE } from "@/lib/altaveu/api";
import { comentariInputSchema, type ComentariResum } from "@/lib/altaveu/api-v3";
import { requireProjecte } from "@/lib/altaveu/acces";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { potComentar, rangComentari } from "@/lib/altaveu/colaboracio/regles";
import { SELECT_COMENTARI, comentarisResum, notificaProjecte, usuarisAmbAcces } from "@/lib/altaveu/colaboracio/servidor";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/**
 * GET /api/altaveu/projectes/[id]/comentaris[?export=<id>] — fils del projecte
 * (G1), amb els comentaris dels revisors externs (G3) de les seves exportacions.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const exportId = req.nextUrl.searchParams.get("export");
  const rows = await prisma.videoComentari.findMany({
    where: { projecteId: r.projecte.id, ...(exportId && ID_RE.test(exportId) ? { exportId } : {}) },
    select: SELECT_COMENTARI,
    orderBy: { createdAt: "asc" },
    take: 1000,
  });
  const comentaris: ComentariResum[] = await comentarisResum(rows, r.ctx.userId, r.nivell);
  return NextResponse.json({ comentaris });
}

/** POST /api/altaveu/projectes/[id]/comentaris — comentari o resposta amb temps (i rang) i mencions. */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const { ctx, session, projecte, nivell } = r;
  if (!potComentar(nivell)) return errorResponse("No pots comentar aquest projecte", "FORBIDDEN", 403);
  const rl = checkRateLimit(`altaveu-comentari:${ctx.userId}`, 60, 60_000);
  if (!rl.allowed) return errorResponse("Massa comentaris seguits: espera un moment", "RATE_LIMITED", 429);
  const parsed = comentariInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;

  let pare: { id: string; autorId: string | null; exportId: string | null; sequenciaId: string | null; pareId: string | null } | null = null;
  if (d.pareId) {
    pare = await prisma.videoComentari.findFirst({ where: { id: d.pareId, projecteId: projecte.id }, select: { id: true, autorId: true, exportId: true, sequenciaId: true, pareId: true } });
    if (!pare) return errorResponse("Comentari no trobat", "NOT_FOUND", 404);
    // Fils d'un sol nivell: una resposta a una resposta penja de l'arrel
    if (pare.pareId) pare = await prisma.videoComentari.findFirst({ where: { id: pare.pareId, projecteId: projecte.id }, select: { id: true, autorId: true, exportId: true, sequenciaId: true, pareId: true } });
    if (!pare) return errorResponse("Comentari no trobat", "NOT_FOUND", 404);
  }
  let exportId = d.exportId ?? pare?.exportId ?? null;
  if (exportId) {
    const ex = await prisma.videoExport.findFirst({ where: { id: exportId, projecteId: projecte.id }, select: { id: true } });
    if (!ex) exportId = null;
  }
  const rang = rangComentari(d.t, d.tFi);
  // Mencions: només usuaris que poden veure el projecte (mai d'un altre municipi)
  const mencions = d.mencions?.length ? await usuarisAmbAcces(projecte, d.mencions.filter((m) => m !== ctx.userId)) : [];

  const row = await prisma.videoComentari.create({
    data: {
      projecteId: projecte.id,
      exportId,
      pareId: pare?.id ?? null,
      autorId: ctx.userId,
      sequenciaId: d.sequenciaId ?? pare?.sequenciaId ?? null,
      t: rang.t,
      tFi: rang.tFi,
      text: d.text,
      mencions,
    },
    select: SELECT_COMENTARI,
  });

  const p = await prisma.videoProjecte.findUnique({ where: { id: projecte.id }, select: { titol: true, espaiMunicipal: { select: { slug: true } } } });
  const nom = session.user.name || "Algú";
  const titolP = p?.titol || "un projecte";
  const ref = { ...projecte, espaiMunicipal: p?.espaiMunicipal ?? null };
  if (mencions.length) await notificaProjecte(ref, mencions, { titol: `${nom} t'ha mencionat a «${titolP}»`, cos: d.text, actorId: ctx.userId, sufix: `?comentari=${row.id}` });
  if (pare?.autorId && !mencions.includes(pare.autorId)) await notificaProjecte(ref, [pare.autorId], { titol: `${nom} ha respost al teu comentari a «${titolP}»`, cos: d.text, actorId: ctx.userId, sufix: `?comentari=${row.id}` });

  await audit(
    auditAltaveuParams(session, req, {
      action: "ALTAVEU_COMENTARI_CREATE",
      resource: "VideoComentari",
      resourceId: row.id,
      espaiId: projecte.espaiMunicipalId,
      details: { projecteId: projecte.id, resposta: !!pare, mencions: mencions.length, exportId },
    }),
  );
  const [resum] = await comentarisResum([row], ctx.userId, nivell);
  return NextResponse.json({ comentari: resum }, { status: 201 });
}
