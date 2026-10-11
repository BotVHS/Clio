/**
 * POST /api/public/altaveu/revisio/[token]/comentaris — comentari amb temps d'un
 * revisor sense compte (G3). Límit de freqüència per IP i per enllaç, filtre
 * d'spam i camp parany (`web`). Queda a l'exportació de l'enllaç i notifica
 * qui l'ha creat.
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { audit, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit, ipClientLimit } from "@/lib/rate-limit";
import { comentariPublicInputSchema } from "@/lib/altaveu/api-v3";
import { LIMIT_COMENTARIS_PUBLICS, rangComentari, semblaSpam } from "@/lib/altaveu/colaboracio/regles";
import { notificaProjecte } from "@/lib/altaveu/colaboracio/servidor";
import { CAPCALERES_PUBLIQUES, comentarisPublics, resolEnllac } from "@/lib/altaveu/colaboracio/revisio-publica";

type Params = { params: { token: string } };

export const dynamic = "force-dynamic";

function err(error: string, code: string, status: number) {
  return NextResponse.json({ error, code }, { status, headers: CAPCALERES_PUBLIQUES });
}

export async function POST(req: NextRequest, { params }: Params) {
  const ip = ipClientLimit(req) ?? "?";
  const L = LIMIT_COMENTARIS_PUBLICS;
  if (!checkRateLimit(`altaveu-revisio-com-ip:${ip}`, L.perIp.max, L.perIp.finestraMs).allowed) return err("Has enviat massa comentaris seguits. Espera uns minuts.", "RATE_LIMITED", 429);
  const enllac = await resolEnllac(params.token);
  if (!enllac) return err("Enllaç caducat o inexistent", "NOT_FOUND", 404);
  if (!enllac.permetComentaris) return err("Aquest enllaç no admet comentaris", "FORBIDDEN", 403);
  if (!checkRateLimit(`altaveu-revisio-com-enllac:${enllac.id}`, L.perEnllac.max, L.perEnllac.finestraMs).allowed) return err("Massa comentaris en aquest enllaç. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  // Camp parany: els robots l'omplen; es respon com si s'hagués desat
  if (body && typeof body.web === "string" && body.web.trim()) return NextResponse.json({ ok: true }, { status: 201, headers: CAPCALERES_PUBLIQUES });
  const parsed = comentariPublicInputSchema.safeParse(body);
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  if (semblaSpam(d.text) || semblaSpam(d.nom)) return err("El comentari conté massa enllaços", "VALIDATION_ERROR", 422);
  const durada = enllac.export.durada ?? 24 * 3600;
  if (d.t > durada + 1) return err("El temps és fora del vídeo", "VALIDATION_ERROR", 422);
  const total = await prisma.videoComentari.count({ where: { enllacId: enllac.id } });
  if (total >= L.maxPerEnllac) return err("Aquest enllaç ja té el màxim de comentaris", "RATE_LIMITED", 429);

  // Resposta: només a un fil fet amb aquest mateix enllaç
  let pareId: string | null = null;
  if (d.pareId) {
    const pare = await prisma.videoComentari.findFirst({ where: { id: d.pareId, enllacId: enllac.id, pareId: null }, select: { id: true } });
    if (!pare) return err("Comentari no trobat", "NOT_FOUND", 404);
    pareId = pare.id;
  }
  const rang = rangComentari(d.t, d.tFi);
  const row = await prisma.videoComentari.create({
    data: { projecteId: enllac.projecteId, exportId: enllac.export.id, enllacId: enllac.id, pareId, nomExtern: d.nom, t: rang.t, tFi: rang.tFi, text: d.text },
    select: { id: true },
  });

  const creador = await prisma.videoEnllacRevisio.findUnique({ where: { id: enllac.id }, select: { creatPerId: true } });
  const p = await prisma.videoProjecte.findUnique({
    where: { id: enllac.projecteId },
    select: { id: true, titol: true, propietariId: true, espaiMunicipalId: true, visibilitat: true, membres: { select: { userId: true, rol: true } }, espaiMunicipal: { select: { slug: true } } },
  });
  if (p) {
    const dest = [creador?.creatPerId, p.propietariId].filter((x): x is string => !!x);
    await notificaProjecte(p, dest, { titol: `${d.nom} ha comentat «${p.titol || "el vídeo"}» (revisió externa)`, cos: d.text, actorId: null, sufix: `?comentari=${row.id}` });
  }
  await audit({
    userId: null,
    action: "ALTAVEU_COMENTARI_EXTERN",
    resource: "VideoComentari",
    resourceId: row.id,
    details: { enllacId: enllac.id, exportId: enllac.export.id, projecteId: enllac.projecteId },
    espaiId: enllac.espaiMunicipalId,
    ipAddress: ip === "?" ? null : ip,
    userAgent: getUserAgent(req),
    outcome: "SUCCESS",
  });
  return NextResponse.json({ ok: true, comentaris: await comentarisPublics(enllac) }, { status: 201, headers: CAPCALERES_PUBLIQUES });
}
