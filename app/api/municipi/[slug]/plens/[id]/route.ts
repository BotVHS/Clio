import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { cancelJob } from "@/lib/runpod";
import { configTranscriptor } from "@/lib/municipi-plens-transcriptor-server";
import { transcriptorDeFeina } from "@/lib/municipi-plens-transcriptor";
import { abortarLocal, esborrarAudio } from "@/lib/municipi-plens-pipeline";
import { esborrarFitxerDocument } from "@/lib/municipi-plens-documents";
import { PLE_DETALL_INCLUDE, serialitzarDetall } from "@/lib/municipi-plens-db";
import { retiraVideoPle } from "@/lib/municipi-plens-videos";
import { esEstatActiu } from "@/lib/municipi-plens";
import { mapaDe } from "@/lib/municipi-grups";

type Params = { params: { slug: string; id: string } };

const autor = PLE_DETALL_INCLUDE;

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;

  const ple = await prisma.municipiPle.findFirst({
    where: { id: params.id, espaiId: perm.access.espai.id },
    include: autor,
  });
  if (!ple) return errorResponse("No trobat", "NOT_FOUND", 404);
  return NextResponse.json(serialitzarDetall(ple, canMunicipi(perm.access, "plens", "EDIT")));
}

const patchSchema = z.object({
  titol: z.string().trim().min(1).max(300).optional(),
  dataPle: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).nullable().optional(),
  descripcio: z.string().trim().max(10_000).nullable().optional(),
  /** Ordre del dia: un punt per línia */
  ordreDia: z.string().trim().max(20_000).nullable().optional(),
  /** Mes/any al qual correspon el ple; null = el de la data de celebració */
  periode: z.object({ any: z.number().int().min(1980).max(2100), mes: z.number().int().min(1).max(12) }).nullable().optional(),
  parlants: z
    .record(z.string().regex(/^[A-Za-z0-9_ -]{1,40}$/), z.string().trim().max(80))
    .refine((r) => Object.keys(r).length <= 100, "Massa parlants")
    .optional(),
  /** Parlant de la diarització → regidor (null treu l'assignació); es fusiona amb l'existent */
  parlantsRegidors: z
    .record(z.string().regex(/^[A-Za-z0-9_ -]{1,40}$/), z.string().max(40).nullable())
    .refine((r) => Object.keys(r).length <= 100, "Massa parlants")
    .optional(),
  /** Correcció d'uns segments concrets: id = regidor, "" = no identificat, null = treu la correcció */
  assignarSegments: z
    .object({ indexs: z.array(z.number().int().min(0).max(200_000)).min(1).max(20_000), regidorId: z.string().max(40).nullable() })
    .optional(),
});

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "EDIT");
  if (!perm.ok) return perm.response;

  const ple = await prisma.municipiPle.findFirst({
    where: { id: params.id, espaiId: perm.access.espai.id },
    select: { id: true, parlantsRegidors: true, segmentsRegidors: true },
  });
  if (!ple) return errorResponse("No trobat", "NOT_FOUND", 404);

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;

  const data: Prisma.MunicipiPleUpdateInput = {};
  if (d.titol !== undefined) data.titol = d.titol;
  if (d.dataPle !== undefined) data.dataPle = d.dataPle ? new Date(d.dataPle.length === 10 ? `${d.dataPle}T12:00:00Z` : d.dataPle) : null;
  if (d.descripcio !== undefined) data.descripcio = d.descripcio || null;
  if (d.ordreDia !== undefined) data.ordreDia = d.ordreDia || null;
  if (d.periode !== undefined) {
    data.periodeAny = d.periode?.any ?? null;
    data.periodeMes = d.periode?.mes ?? null;
  }
  if (d.parlants !== undefined) {
    // Noms buits = torna al nom per defecte
    data.parlants = Object.fromEntries(Object.entries(d.parlants).filter(([, v]) => v)) as Prisma.InputJsonValue;
  }

  // Assignacions a regidors: els ids han de ser regidors d'aquest mateix espai
  const idsRegidors = new Set<string>([
    ...Object.values(d.parlantsRegidors ?? {}).filter((v): v is string => !!v),
    ...(d.assignarSegments?.regidorId ? [d.assignarSegments.regidorId] : []),
  ]);
  if (idsRegidors.size) {
    const n = await prisma.municipiRegidor.count({ where: { espaiId: perm.access.espai.id, id: { in: Array.from(idsRegidors) } } });
    if (n !== idsRegidors.size) return errorResponse("Regidor no vàlid", "VALIDATION_ERROR", 400);
  }
  if (d.parlantsRegidors) {
    const mapa = mapaDe(ple.parlantsRegidors);
    for (const [k, v] of Object.entries(d.parlantsRegidors)) {
      if (v) mapa[k] = v;
      else delete mapa[k];
    }
    data.parlantsRegidors = mapa as Prisma.InputJsonValue;
  }
  if (d.assignarSegments) {
    const mapa = mapaDe(ple.segmentsRegidors);
    for (const i of d.assignarSegments.indexs) {
      if (d.assignarSegments.regidorId === null) delete mapa[String(i)];
      else mapa[String(i)] = d.assignarSegments.regidorId;
    }
    data.segmentsRegidors = mapa as Prisma.InputJsonValue;
  }

  const updated = await prisma.municipiPle.update({ where: { id: ple.id }, data, include: autor });
  if (d.titol !== undefined || d.descripcio !== undefined || d.ordreDia !== undefined || d.periode !== undefined || d.dataPle !== undefined) {
    // Fragment META de la Cerca Global (títol, descripció, ordre del dia)
    void import("@/lib/municipi-plens-index").then((m) => m.actualitzarMeta(ple.id)).catch(() => null);
  }
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_PLE_UPDATE", resource: "MunicipiPle", resourceId: ple.id,
    details: { espaiId: perm.access.espai.id, camps: Object.keys(data) },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(serialitzarDetall(updated, true));
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens.eliminar", "EDIT");
  if (!perm.ok) return perm.response;

  const ple = await prisma.municipiPle.findFirst({
    where: { id: params.id, espaiId: perm.access.espai.id },
    include: { documents: { select: { path: true } } },
  });
  if (!ple) return errorResponse("No trobat", "NOT_FOUND", 404);

  // Atura primer el processament perquè la GPU no continuï facturant
  if (esEstatActiu(ple.estat)) {
    await prisma.municipiPle.update({ where: { id: ple.id }, data: { estat: "CANCELLAT" } });
    abortarLocal(ple.id);
    // Al transcriptor on es va enviar (RunPod o el servidor propi)
    const cfg = configTranscriptor(transcriptorDeFeina(ple.transcriptor));
    if (cfg && ple.runpodJobId) await cancelJob(cfg, ple.runpodJobId).catch(() => null);
  }
  await prisma.municipiPle.delete({ where: { id: ple.id } });
  await esborrarAudio(ple.audioPath);
  // Còpia del vídeo al Drive: a la paperera (recuperable 30 dies per un admin)
  await retiraVideoPle(ple);
  for (const d of ple.documents) await esborrarFitxerDocument(d.path);

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_PLE_DELETE", resource: "MunicipiPle", resourceId: ple.id,
    details: { espaiId: perm.access.espai.id, youtubeId: ple.youtubeId },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
