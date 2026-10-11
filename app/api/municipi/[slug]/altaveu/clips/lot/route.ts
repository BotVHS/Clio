import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import {
  DURADA_MIN,
  arrodoneix,
  duradaSortida,
  nouId,
  normalitzaTrams,
  regenerarSubtitols,
  retolsAutomatics,
  type EdicioClip,
} from "@/lib/altaveu";
import { altaveuConfig, comprovaEspai, encuarPreparacio, posicionsCua } from "@/lib/altaveu-pipeline";
import {
  CLIP_INCLUDE,
  carregarConsistori,
  clipResum,
  construirEdicio,
  regidorPrincipal,
  regidorsRetol,
  segmentsContext,
} from "@/lib/altaveu-db";
import { dataReferenciaPle } from "@/lib/municipi-grups";

type Params = { params: { slug: string } };

const formatSchema = z.enum(["9:16", "1:1", "4:5", "16:9"]);
const temps = z.number().finite().min(0).max(24 * 3600);

const schema = z.object({
  pleId: z.string().regex(/^[a-z0-9]{10,40}$/i),
  torns: z
    .array(z.object({ inici: temps, fi: temps, regidorId: z.string().max(40).nullable().optional(), ref: z.string().max(200).optional() }))
    .min(1)
    .max(20),
  mode: z.enum(["un-per-torn", "un-sol-clip"]),
  plantilla: z.enum(["classic", "ressaltat", "paraula", "caixa", "editorial"]).optional(),
  format: formatSchema.optional(),
  exportar: z.array(formatSchema).max(4).optional(),
});

/**
 * POST /api/municipi/[slug]/altaveu/clips/lot — diversos torns seleccionats al
 * visor del ple: un clip per torn, o un sol clip amb un tram per torn.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const cfg = altaveuConfig();

  const ple = await prisma.municipiPle.findFirst({
    where: { id: d.pleId, espaiId },
    select: { id: true, estat: true, transcripcio: true, parlantsRegidors: true, segmentsRegidors: true, dataPle: true, periodeAny: true, periodeMes: true, duradaSegons: true },
  });
  if (!ple) return errorResponse("Ple no trobat", "NOT_FOUND", 404);
  const segs = (ple.transcripcio as { segments?: unknown[] } | null)?.segments;
  if (ple.estat !== "COMPLETAT" || !Array.isArray(segs) || !segs.length) return errorResponse("Aquest ple encara no està transcrit", "NOT_TRANSCRIBED", 409);

  const senseEspai = await comprovaEspai(espaiId);
  if (senseEspai) return errorResponse(senseEspai, "INSUFFICIENT_STORAGE", 507);

  const limitFi = ple.duradaSegons ?? Infinity;
  const torns = d.torns
    .map((t) => ({ ...t, inici: Math.max(0, t.inici), fi: Math.min(limitFi, t.fi) }))
    .filter((t) => t.fi - t.inici >= DURADA_MIN)
    .sort((a, b) => a.inici - b.inici);
  if (!torns.length) return errorResponse("Cap torn no té un interval vàlid", "INVALID_INTERVAL", 422);

  const consistori = await carregarConsistori(espaiId);
  const dataPle = dataReferenciaPle({ dataPle: ple.dataPle?.toISOString() ?? null, periodeAny: ple.periodeAny, periodeMes: ple.periodeMes });
  const exportar = Array.from(new Set(d.exportar ?? []));

  interface NouClip {
    inici: number;
    fi: number;
    regidorId: string | null;
    ref: string | null;
    edicio: EdicioClip;
  }
  const nous: NouClip[] = [];

  if (d.mode === "un-per-torn") {
    for (const t of torns) {
      if (t.fi - t.inici > cfg.maxTall) return errorResponse(`Un clip pot durar com a màxim ${Math.round(cfg.maxTall / 60)} minuts`, "TOO_LONG", 422);
      const edicio = await construirEdicio(ple, consistori, { inici: t.inici, fi: t.fi, format: d.format, plantilla: d.plantilla });
      const regidorId = t.regidorId && consistori.regidors.has(t.regidorId) ? t.regidorId : regidorPrincipal((await segmentsContext(ple, t.inici, t.fi)).segments, t.inici, t.fi);
      nous.push({ inici: t.inici, fi: t.fi, regidorId, ref: t.ref ?? null, edicio });
    }
  } else {
    const inici = torns[0].inici;
    const fi = Math.max(...torns.map((t) => t.fi));
    // Un tram per torn (els buits de menys d'1 s s'omplen)
    const trams = normalitzaTrams(torns.map((t) => ({ id: nouId("t"), inici: arrodoneix(t.inici), fi: arrodoneix(t.fi) })));
    for (let i = trams.length - 1; i > 0; i--) {
      if (trams[i].inici - trams[i - 1].fi < 1) {
        trams[i - 1].fi = trams[i].fi;
        trams.splice(i, 1);
      }
    }
    const dur = duradaSortida(trams);
    if (dur > cfg.maxTall) return errorResponse(`Un clip pot durar com a màxim ${Math.round(cfg.maxTall / 60)} minuts`, "TOO_LONG", 422);
    if (fi - inici > cfg.maxTall + 2 * cfg.marge) return errorResponse("Els torns són massa lluny entre ells per fer-ne un sol clip", "TOO_LONG", 422);
    const base = await construirEdicio(ple, consistori, { inici, fi, format: d.format, plantilla: d.plantilla });
    const { segments } = await segmentsContext(ple, inici - 1, fi + 1);
    const edicio: EdicioClip = { ...base, trams };
    edicio.subtitols = regenerarSubtitols(edicio, segments, false);
    edicio.retols = retolsAutomatics(segments, trams, regidorsRetol(consistori, dataPle), edicio.formatActiu);
    const regidorId = regidorPrincipal(segments, inici, fi);
    nous.push({ inici, fi, regidorId, ref: torns.map((t) => t.ref).filter(Boolean).join(",").slice(0, 200) || null, edicio });
  }

  const creats = [];
  for (const n of nous) {
    const clip = await prisma.municipiClip.create({
      data: {
        espaiId,
        pleId: ple.id,
        autorId: perm.session.user.id,
        editorId: perm.session.user.id,
        estat: "PENDENT",
        fase: "A la cua",
        origenTipus: "SELECCIO",
        origenInici: n.inici,
        origenFi: n.fi,
        origenRef: n.ref,
        regidorId: n.regidorId,
        tallInici: n.edicio.trams[0].inici,
        tallFi: n.edicio.trams[n.edicio.trams.length - 1].fi,
        duradaSegons: duradaSortida(n.edicio.trams),
        edicio: n.edicio as unknown as Prisma.InputJsonValue,
        exportarEnLlest: exportar,
      },
      include: CLIP_INCLUDE,
    });
    await encuarPreparacio(clip.id, 0);
    creats.push(clip);
  }

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_ALTAVEU_CLIP_CREATE", resource: "MunicipiClip", resourceId: creats[0]?.id ?? null,
    details: { espaiId, pleId: ple.id, mode: d.mode, clips: creats.map((c) => c.id), exportar },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  const posicions = await posicionsCua();
  return NextResponse.json({ clips: creats.map((c) => clipResum(c, consistori, params.slug, posicions)) }, { status: 201 });
}
