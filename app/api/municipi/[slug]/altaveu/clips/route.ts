import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { CLIP_ESTATS_ACTIUS, DURADA_MIN, EXPORT_ESTATS_ACTIUS, duradaSortida, type ClipsLlistaResponse } from "@/lib/altaveu";
import { altaveuConfig, comprovaEspai, encuarPreparacio, posicionsCua } from "@/lib/altaveu-pipeline";
import {
  CLIP_INCLUDE,
  carregarConsistori,
  clipResum,
  construirEdicio,
  detallPerApi,
  regidorPrincipal,
  segmentsContext,
} from "@/lib/altaveu-db";

type Params = { params: { slug: string } };

export const dynamic = "force-dynamic";

/** GET /api/municipi/[slug]/altaveu/clips — cua de clips amb filtres i cursor. */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "VIEW");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const sp = req.nextUrl.searchParams;

  const where: Prisma.MunicipiClipWhereInput = { espaiId };
  const estat = sp.get("estat")?.trim();
  if (estat === "actius") where.estat = { in: CLIP_ESTATS_ACTIUS };
  else if (estat) where.estat = { in: estat.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 10) };
  const pleId = sp.get("pleId");
  if (pleId && /^[a-z0-9]{10,40}$/i.test(pleId)) where.pleId = pleId;
  const regidorId = sp.get("regidorId");
  if (regidorId && /^[a-z0-9]{10,40}$/i.test(regidorId)) where.regidorId = regidorId;
  if (sp.get("autor") === "me") where.autorId = perm.session.user.id;
  const q = sp.get("q")?.trim().slice(0, 100);
  if (q) where.OR = [{ titol: { contains: q, mode: "insensitive" } }, { ple: { titol: { contains: q, mode: "insensitive" } } }];
  if (sp.get("exportats") === "true" || sp.get("exportats") === "1") where.exportacions = { some: { estat: "COMPLETAT", path: { not: null } } };

  const limit = Math.min(100, Math.max(1, parseInt(sp.get("limit") ?? "30", 10) || 30));
  const cursor = sp.get("cursor");
  const rows = await prisma.municipiClip.findMany({
    where,
    include: CLIP_INCLUDE,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(cursor && /^[a-z0-9]{10,40}$/i.test(cursor) ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const pagina = rows.slice(0, limit);

  const [consistori, posicions, clipsActius, exportsActius] = await Promise.all([
    carregarConsistori(espaiId),
    posicionsCua(),
    prisma.municipiClip.count({ where: { espaiId, estat: { in: CLIP_ESTATS_ACTIUS } } }),
    prisma.municipiClipExport.count({ where: { clip: { espaiId }, estat: { in: EXPORT_ESTATS_ACTIUS } } }),
  ]);
  const body: ClipsLlistaResponse = {
    clips: pagina.map((r) => clipResum(r, consistori, params.slug, posicions)),
    seguent: rows.length > limit ? pagina[pagina.length - 1].id : null,
    actius: clipsActius + exportsActius,
  };
  return NextResponse.json(body);
}

const formatSchema = z.enum(["9:16", "1:1", "4:5", "16:9"]);
const temps = z.number().finite().min(0).max(24 * 3600);

const crearSchema = z.object({
  pleId: z.string().regex(/^[a-z0-9]{10,40}$/i),
  origen: z.object({
    tipus: z.enum(["TORN", "SELECCIO", "MOMENT_IA", "CERCA", "MANUAL"]),
    inici: temps,
    fi: temps,
    ref: z.string().max(200).optional(),
  }),
  inici: temps,
  fi: temps,
  titol: z.string().trim().max(200).optional(),
  regidorId: z.string().max(40).nullable().optional(),
  plantilla: z.enum(["classic", "ressaltat", "paraula", "caixa", "editorial"]).optional(),
  format: formatSchema.optional(),
  enquadre: z
    .object({
      mode: z.enum(["retall", "encaixat", "difuminat"]).optional(),
      cx: z.number().min(0).max(1).optional(),
      cy: z.number().min(0).max(1).optional(),
      zoom: z.number().min(1).max(3).optional(),
      fons: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    })
    .optional(),
  subtitols: z.boolean().optional(),
  ganxo: z.string().trim().max(200).optional(),
  exportar: z.array(formatSchema).max(4).optional(),
});

/** POST /api/municipi/[slug]/altaveu/clips — crea un clip i n'encua la preparació. */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const parsed = crearSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const cfg = altaveuConfig();

  const ple = await prisma.municipiPle.findFirst({
    where: { id: d.pleId, espaiId },
    select: { id: true, estat: true, transcripcio: true, parlantsRegidors: true, segmentsRegidors: true, dataPle: true, periodeAny: true, periodeMes: true, duradaSegons: true, titol: true },
  });
  if (!ple) return errorResponse("Ple no trobat", "NOT_FOUND", 404);
  const segs = (ple.transcripcio as { segments?: unknown[] } | null)?.segments;
  if (ple.estat !== "COMPLETAT" || !Array.isArray(segs) || !segs.length) {
    return errorResponse("Aquest ple encara no està transcrit", "NOT_TRANSCRIBED", 409);
  }

  const inici = Math.max(0, d.inici);
  const fi = ple.duradaSegons ? Math.min(ple.duradaSegons, d.fi) : d.fi;
  const durada = fi - inici;
  if (!(durada >= DURADA_MIN)) return errorResponse("L'interval del clip no és vàlid", "INVALID_INTERVAL", 422);
  if (durada > cfg.maxTall) return errorResponse(`Un clip pot durar com a màxim ${Math.round(cfg.maxTall / 60)} minuts`, "TOO_LONG", 422);

  const senseEspai = await comprovaEspai(espaiId);
  if (senseEspai) return errorResponse(senseEspai, "INSUFFICIENT_STORAGE", 507);

  const consistori = await carregarConsistori(espaiId);
  if (d.regidorId && !consistori.regidors.has(d.regidorId)) return errorResponse("Regidor no vàlid", "VALIDATION_ERROR", 400);

  const edicio = await construirEdicio(ple, consistori, {
    inici, fi, format: d.format, plantilla: d.plantilla, enquadre: d.enquadre, subtitols: d.subtitols, ganxo: d.ganxo,
  });
  const regidorId = d.regidorId ?? regidorPrincipal((await segmentsContext(ple, inici, fi)).segments, inici, fi);

  const clip = await prisma.municipiClip.create({
    data: {
      espaiId,
      pleId: ple.id,
      autorId: perm.session.user.id,
      editorId: perm.session.user.id,
      titol: d.titol || null,
      estat: "PENDENT",
      fase: "A la cua",
      origenTipus: d.origen.tipus,
      origenInici: d.origen.inici,
      origenFi: d.origen.fi,
      origenRef: d.origen.ref ?? null,
      regidorId,
      tallInici: inici,
      tallFi: fi,
      duradaSegons: duradaSortida(edicio.trams),
      edicio: edicio as unknown as Prisma.InputJsonValue,
      exportarEnLlest: Array.from(new Set(d.exportar ?? [])),
    },
    include: CLIP_INCLUDE,
  });
  await encuarPreparacio(clip.id, 0);

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_ALTAVEU_CLIP_CREATE", resource: "MunicipiClip", resourceId: clip.id,
    details: { espaiId, pleId: ple.id, inici, fi, origen: d.origen.tipus, exportar: d.exportar ?? [] },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ clip: await detallPerApi(clip, perm.access, perm.session.user.id) }, { status: 201 });
}
