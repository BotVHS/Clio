import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { writeFile } from "@/lib/drive-storage";
import { parseAmbit, type TipusActiu } from "@/lib/altaveu/api";
import { MIDA_MAX_ACTIU } from "@/lib/altaveu/api-v3";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import { auditAltaveuParams, espaiPerSlug, filtreVisiblesMarcaPlantilla, potEditarPlantillaOMarca } from "@/lib/altaveu/db";
import { AMB_FITXER, actiuResum, esTipusActiu, validaDadesActiu, validaFitxerActiu } from "@/lib/altaveu/color/actius-db";

export const dynamic = "force-dynamic";

/** Cos màxim d'una pujada d'actiu (el fitxer més gran admès + marge del formulari) */
const MIDA_MAX_COS = Math.max(...Object.values(MIDA_MAX_ACTIU)) + 1024 * 1024;

const INCLUDE = { espaiMunicipal: { select: { id: true, slug: true } } } satisfies Prisma.VideoActiuInclude;

/** GET /api/altaveu/actius?tipus=LUT[&ambit=mun:<slug>] — actius visibles (globals, dels espais de l'usuari i propis). */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const { ctx } = r;
  const tipus = req.nextUrl.searchParams.get("tipus");
  if (tipus && !esTipusActiu(tipus)) return errorResponse("Tipus d'actiu desconegut", "VALIDATION_ERROR", 400);
  const and: Prisma.VideoActiuWhereInput[] = [filtreVisiblesMarcaPlantilla(ctx)];
  if (tipus) and.push({ tipus });
  const ambit = parseAmbit(req.nextUrl.searchParams.get("ambit"));
  if (ambit?.startsWith("mun:")) {
    const espaiId = espaiPerSlug(ctx, ambit.slice(4));
    and.push({ OR: [{ espaiMunicipalId: espaiId ?? "__cap__" }, { espaiMunicipalId: null, global: true }, { espaiMunicipalId: null, propietariId: ctx.userId }] });
  }
  const rows = await prisma.videoActiu.findMany({ where: { AND: and }, include: INCLUDE, orderBy: [{ updatedAt: "desc" }], take: 300 });
  return NextResponse.json({ actius: rows.map((a) => actiuResum(a, ctx)) });
}

const metaSchema = z.object({
  tipus: z.string().refine(esTipusActiu, { message: "Tipus d'actiu desconegut" }),
  nom: z.string().trim().min(1).max(120),
  espaiSlug: z.string().regex(/^[a-z0-9-]{1,80}$/).nullable().optional(),
  global: z.boolean().optional(),
  marcaId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).nullable().optional(),
  llicencia: z.string().max(200).nullable().optional(),
  autor: z.string().max(200).nullable().optional(),
  dades: z.record(z.string(), z.unknown()).nullable().optional(),
});

/**
 * POST /api/altaveu/actius
 *   multipart: fitxer + tipus (LUT | FONT | LOTTIE) + nom [+ espaiSlug, global, llicencia, autor, dades (JSON)]
 *   JSON: { tipus (PREDEFINIT_COLOR | ATRIBUTS | PLANTILLA_GRAFIC), nom, dades, … }
 * Permisos: com les marques (propi amb altaveu = EDIT; d'un espai o global amb altaveu.marca).
 */
export async function POST(req: NextRequest) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const { ctx, session } = r;
  let meta: unknown;
  let fitxer: File | null = null;
  // Seguretat (revisio-seguretat S7): el formulari es llegeix sencer a memòria; es limita abans de llegir-lo
  const midaCos = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(midaCos) && midaCos > MIDA_MAX_COS) return errorResponse("El fitxer és massa gran", "PAYLOAD_TOO_LARGE", 413);
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const fd = await req.formData().catch(() => null);
    if (!fd) return errorResponse("Formulari no vàlid", "VALIDATION_ERROR", 400);
    const f = fd.get("fitxer");
    fitxer = f instanceof File ? f : null;
    let dades: unknown = null;
    try {
      dades = fd.get("dades") ? JSON.parse(String(fd.get("dades"))) : null;
    } catch {
      return errorResponse("Les dades no són JSON vàlid", "VALIDATION_ERROR", 400);
    }
    meta = { tipus: fd.get("tipus"), nom: fd.get("nom") ?? fitxer?.name?.replace(/\.[^.]+$/, ""), espaiSlug: fd.get("espaiSlug") || null, global: fd.get("global") === "true", llicencia: fd.get("llicencia") || null, autor: fd.get("autor") || null, dades };
  } else meta = await req.json().catch(() => null);
  const parsed = metaSchema.safeParse(meta);
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const tipus = d.tipus as TipusActiu;
  const espaiId = d.espaiSlug ? espaiPerSlug(ctx, d.espaiSlug) : null;
  if (d.espaiSlug && !espaiId) return errorResponse("Espai no trobat", "NOT_FOUND", 404);
  const global = !espaiId && !!d.global;
  if (!potEditarPlantillaOMarca(ctx, { propietariId: ctx.userId, espaiMunicipalId: espaiId, global })) return errorResponse("No pots crear actius en aquest àmbit", "FORBIDDEN", 403);

  let dades: Record<string, unknown> = d.dades ?? {};
  let fitxerInfo: { nom: string; mime: string; buf: Buffer } | null = null;
  if (AMB_FITXER.includes(tipus)) {
    if (!fitxer) return errorResponse("Falta el fitxer", "VALIDATION_ERROR", 400);
    if (fitxer.size > MIDA_MAX_ACTIU[tipus]) return errorResponse(`El fitxer supera ${Math.round(MIDA_MAX_ACTIU[tipus] / 1024 / 1024)} MB`, "VALIDATION_ERROR", 422);
    // Les dades lliures de l'usuari no poden créixer sense límit (les del fitxer les calcula el servidor)
    if (JSON.stringify(dades).length > 64 * 1024) return errorResponse("Les dades són massa grans", "VALIDATION_ERROR", 422);
    const buf = Buffer.from(await fitxer.arrayBuffer());
    const v = validaFitxerActiu(tipus, buf, fitxer.name);
    if (!v.ok) return errorResponse(v.error, "VALIDATION_ERROR", 422);
    dades = { ...dades, ...v.dades };
    fitxerInfo = { nom: v.nomFitxer, mime: v.mime, buf };
  } else {
    const v = validaDadesActiu(tipus, d.dades);
    if (!v.ok) return errorResponse(v.error, "VALIDATION_ERROR", 422);
  }

  const a = await prisma.videoActiu.create({
    data: { tipus, nom: d.nom, propietariId: session.user.id, espaiMunicipalId: espaiId, global, marcaId: d.marcaId ?? null, llicencia: d.llicencia ?? null, autor: d.autor ?? null, dades: dades as Prisma.InputJsonValue },
  });
  let row = a;
  if (fitxerInfo) {
    const rel = `altaveu/actius/${a.id}/${fitxerInfo.nom}`;
    try {
      await writeFile(rel, fitxerInfo.buf);
    } catch (err) {
      await prisma.videoActiu.delete({ where: { id: a.id } }).catch(() => null);
      throw err;
    }
    row = await prisma.videoActiu.update({ where: { id: a.id }, data: { fitxerPath: rel, mime: fitxerInfo.mime, mida: fitxerInfo.buf.length, hash: createHash("sha256").update(fitxerInfo.buf).digest("hex") } });
  }
  await audit(auditAltaveuParams(session, req, { action: "ALTAVEU_ACTIU_CREATE", resource: "VideoActiu", resourceId: a.id, espaiId, details: { tipus, global, mida: fitxerInfo?.buf.length ?? null } }));
  const out = await prisma.videoActiu.findUniqueOrThrow({ where: { id: row.id }, include: INCLUDE });
  return NextResponse.json({ actiu: actiuResum(out, ctx) }, { status: 201 });
}
