import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { filtreRecursosVisibles, potCrear, requireAltaveuApi, visibilitatsPermeses } from "@/lib/altaveu/acces";
import { espaiPerSlug } from "@/lib/altaveu/db";
import { carpetaResum, filtreCarpetesVisibles } from "@/lib/altaveu/mitjans/carpetes";

export const dynamic = "force-dynamic";

/**
 * GET /api/altaveu/carpetes[?espai=slug] (F7) — carpetes i col·leccions visibles
 * i l'organització dels mitjans visibles: `{ carpetes, recursos: { [id]: { etiquetes, carpetes } }, etiquetes }`.
 */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const slug = req.nextUrl.searchParams.get("espai");
  const espaiId = slug ? espaiPerSlug(r.ctx, slug) : undefined;
  const filtreEspai = slug ? { espaiMunicipalId: espaiId ?? "__cap__" } : {};
  const [carpetes, recursos] = await Promise.all([
    prisma.videoCarpeta.findMany({ where: { AND: [filtreCarpetesVisibles(r.ctx), filtreEspai] }, include: { _count: { select: { recursos: true } } }, orderBy: [{ tipus: "asc" }, { nom: "asc" }], take: 500 }),
    prisma.videoRecurs.findMany({ where: { AND: [filtreRecursosVisibles(r.ctx), { estat: { not: "ARXIVAT" } }] }, select: { id: true, etiquetes: true, carpetes: { select: { carpetaId: true } } }, orderBy: { createdAt: "desc" }, take: 2000 }),
  ]);
  const visibles = new Set(carpetes.map((c) => c.id));
  const org: Record<string, { etiquetes: string[]; carpetes: string[] }> = {};
  const totes = new Map<string, number>();
  for (const x of recursos) {
    const cs = x.carpetes.map((c) => c.carpetaId).filter((id) => visibles.has(id));
    if (!x.etiquetes.length && !cs.length) continue;
    org[x.id] = { etiquetes: x.etiquetes, carpetes: cs };
    for (const t of x.etiquetes) totes.set(t, (totes.get(t) ?? 0) + 1);
  }
  return NextResponse.json({
    carpetes: carpetes.map((c) => carpetaResum(c, r.ctx)),
    recursos: org,
    etiquetes: Array.from(totes.entries()).sort((a, b) => b[1] - a[1]).map(([nom, n]) => ({ nom, n })),
  });
}

const schema = z.object({
  nom: z.string().trim().min(1).max(80),
  tipus: z.enum(["CARPETA", "COLLECCIO"]).default("CARPETA"),
  pareId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).nullable().optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable().optional(),
  espai: z.string().max(80).nullable().optional(),
  visibilitat: z.enum(["PRIVAT", "ESPAI", "ORGANITZACIO"]).default("PRIVAT"),
});

/** POST /api/altaveu/carpetes — crea una carpeta o col·lecció */
export async function POST(req: NextRequest) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const espaiMunicipalId = d.espai ? espaiPerSlug(r.ctx, d.espai) : null;
  if (d.espai && !espaiMunicipalId) return errorResponse("Espai no trobat", "NOT_FOUND", 404);
  if (!potCrear(r.ctx, espaiMunicipalId)) return errorResponse("No pots crear carpetes aquí", "FORBIDDEN", 403);
  if (!visibilitatsPermeses(r.ctx, espaiMunicipalId).includes(d.visibilitat)) return errorResponse("Visibilitat no permesa", "VALIDATION_ERROR", 400);
  if (d.pareId) {
    const pare = await prisma.videoCarpeta.findFirst({ where: { AND: [filtreCarpetesVisibles(r.ctx), { id: d.pareId, tipus: "CARPETA" }] }, select: { id: true } });
    if (!pare) return errorResponse("La carpeta pare no existeix", "VALIDATION_ERROR", 400);
  }
  const row = await prisma.videoCarpeta.create({
    data: { nom: d.nom, tipus: d.tipus, pareId: d.tipus === "CARPETA" ? d.pareId ?? null : null, color: d.color ?? null, propietariId: r.ctx.userId, espaiMunicipalId, visibilitat: d.visibilitat },
    include: { _count: { select: { recursos: true } } },
  });
  return NextResponse.json({ carpeta: carpetaResum(row, r.ctx) }, { status: 201 });
}
