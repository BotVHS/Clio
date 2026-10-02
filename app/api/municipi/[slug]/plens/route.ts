import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { runpodPlensConfig } from "@/lib/runpod";
import { encuarPle, plensConcurrencia, plensPublicBaseUrl } from "@/lib/municipi-plens-pipeline";
import { PLE_RESUM_SELECT, serialitzarResum } from "@/lib/municipi-plens-db";
import {
  PLE_ESTATS_ACTIUS,
  PLENS_MAX_LOT,
  youtubeCanonicalUrl,
  youtubeIdFromUrl,
  type PlensCrearResponse,
  type PlensLlistaResponse,
  type PlensResumEstat,
} from "@/lib/municipi-plens";

type Params = { params: { slug: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  const [items, grups] = await Promise.all([
    prisma.municipiPle.findMany({
      where: {
        espaiId,
        ...(q && {
          OR: [
            { titol: { contains: q, mode: "insensitive" as const } },
            { canal: { contains: q, mode: "insensitive" as const } },
            { descripcio: { contains: q, mode: "insensitive" as const } },
            { youtubeId: q },
          ],
        }),
      },
      orderBy: [{ dataPle: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 1000,
      select: PLE_RESUM_SELECT,
    }),
    prisma.municipiPle.groupBy({ by: ["estat"], where: { espaiId }, _count: { _all: true } }),
  ]);

  const n = (estats: string[]) => grups.filter((g) => estats.includes(g.estat)).reduce((a, g) => a + g._count._all, 0);
  const resum: PlensResumEstat = {
    total: n(grups.map((g) => g.estat)),
    actius: n([...PLE_ESTATS_ACTIUS]),
    enCua: n(["PENDENT"]),
    processant: n(["DESCARREGANT", "ENVIAT", "TRANSCRIVINT"]),
    completats: n(["COMPLETAT"]),
    errors: n(["ERROR"]),
  };

  const body: PlensLlistaResponse = {
    items: items.map(serialitzarResum),
    resum,
    config: {
      runpodConfigurat: !!runpodPlensConfig(),
      urlPublicaConfigurada: !!plensPublicBaseUrl(),
      concurrencia: plensConcurrencia(),
      maxLot: PLENS_MAX_LOT,
    },
  };
  return NextResponse.json(body);
}

const crearSchema = z.object({
  urls: z.array(z.string().max(500)).min(1, "Afegeix almenys un enllaç").max(PLENS_MAX_LOT, `Màxim ${PLENS_MAX_LOT} vídeos per enviament`),
  /** S'apliquen a tots els vídeos creats (pensat per a l'alta d'un sol ple) */
  metadades: z
    .object({
      titol: z.string().trim().max(300).optional(),
      dataPle: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      periode: z.object({ any: z.number().int().min(1980).max(2100), mes: z.number().int().min(1).max(12) }).nullable().optional(),
      descripcio: z.string().trim().max(10_000).nullable().optional(),
      ordreDia: z.string().trim().max(20_000).nullable().optional(),
    })
    .optional(),
});

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const rl = checkRateLimit(`plens-crear:${perm.session.user.id}`, 20, 10 * 60_000);
  if (!rl.allowed) return errorResponse("Massa enviaments seguits: espera uns minuts", "RATE_LIMITED", 429);

  const parsed = crearSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);

  const invalids: string[] = [];
  const ids: string[] = [];
  for (const raw of parsed.data.urls) {
    const id = youtubeIdFromUrl(raw);
    if (!id) {
      if (raw.trim()) invalids.push(raw.trim().slice(0, 200));
    } else if (!ids.includes(id)) ids.push(id);
  }

  const existents = await prisma.municipiPle.findMany({
    where: { espaiId, youtubeId: { in: ids } },
    select: { youtubeId: true },
  });
  const jaHi = new Set(existents.map((e) => e.youtubeId));
  const nous = ids.filter((id) => !jaHi.has(id));
  const duplicats = ids.filter((id) => jaHi.has(id)).map(youtubeCanonicalUrl);

  const loteId = nous.length > 1 ? crypto.randomUUID() : null;
  const creats = [];
  for (const youtubeId of nous) {
    try {
      creats.push(
        await prisma.municipiPle.create({
          data: {
            espaiId,
            autorId: perm.session.user.id,
            youtubeId,
            youtubeUrl: youtubeCanonicalUrl(youtubeId),
            miniatura: `https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`,
            loteId,
            fase: "Esperant torn",
            titol: parsed.data.metadades?.titol || null,
            dataPle: parsed.data.metadades?.dataPle ? new Date(`${parsed.data.metadades.dataPle}T12:00:00Z`) : null,
            periodeAny: parsed.data.metadades?.periode?.any ?? null,
            periodeMes: parsed.data.metadades?.periode?.mes ?? null,
            descripcio: parsed.data.metadades?.descripcio || null,
            ordreDia: parsed.data.metadades?.ordreDia || null,
          },
          select: PLE_RESUM_SELECT,
        })
      );
    } catch (e) {
      // Doble enviament simultani: l'altra petició ja l'ha creat
      if ((e as { code?: string })?.code === "P2002") duplicats.push(youtubeCanonicalUrl(youtubeId));
      else throw e;
    }
  }

  // Per ordre d'arribada: la cua n'executa PLENS_CONCURRENCIA alhora
  for (const p of creats) await encuarPle(p.id, 0);

  if (creats.length) {
    await audit({
      userId: perm.session.user.id, userEmail: perm.session.user.email,
      action: "MUNICIPI_PLE_CREATE", resource: "MunicipiPle", resourceId: loteId ?? creats[0].id,
      details: { espaiId, n: creats.length, youtubeIds: creats.map((c) => c.youtubeId) },
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
  }

  const body: PlensCrearResponse = { loteId, creats: creats.map(serialitzarResum), duplicats, invalids };
  return NextResponse.json(body, { status: creats.length ? 201 : 200 });
}
