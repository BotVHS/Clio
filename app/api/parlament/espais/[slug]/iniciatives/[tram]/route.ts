import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { slugATram } from "@/lib/parlament-siap-core";
import { carregaIniciativa } from "@/lib/parlament-iniciatives-server";
import { actualitzaTramits, sincronitzaTerminisIniciativa } from "@/lib/parlament-iniciatives-sync";

type Params = { params: { slug: string; tram: string } };

/** GET /api/parlament/espais/[slug]/iniciatives/[tram] — fitxa (tram en format 250-00700-15). */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "iniciatives", "VIEW");
  if (!perm.ok) return perm.response;
  const numTram = slugATram(params.tram);
  if (!numTram) return errorResponse("Número de tramitació invàlid", "VALIDATION_ERROR", 400);
  const ini = await carregaIniciativa(perm.access.espai, numTram, { id: perm.session.user.id, role: perm.session.user.role });
  if (!ini) return errorResponse("Iniciativa no trobada", "NOT_FOUND", 404);
  return NextResponse.json(ini);
}

const patchSchema = z
  .object({
    seguida: z.boolean().optional(),
    notes: z.string().max(10_000).nullable().optional(),
  })
  .refine((b) => b.seguida !== undefined || b.notes !== undefined, { message: "Res a actualitzar" });

/** PATCH — seguir / deixar de seguir i notes internes de l'equip. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "iniciatives", "EDIT");
  if (!perm.ok) return perm.response;
  const numTram = slugATram(params.tram);
  if (!numTram) return errorResponse("Número de tramitació invàlid", "VALIDATION_ERROR", 400);
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;
  const ini = await prisma.parlamentIniciativa.findFirst({ where: { espaiId, numTram }, select: { id: true, seguida: true } });
  if (!ini) return errorResponse("Iniciativa no trobada", "NOT_FOUND", 404);
  const b = parsed.data;

  if (b.seguida !== undefined && b.seguida !== ini.seguida) {
    await prisma.parlamentIniciativa.update({
      where: { id: ini.id },
      data: { seguida: b.seguida, seguidaPerId: b.seguida ? perm.session.user.id : null, seguidaAt: b.seguida ? new Date() : null },
    });
    // Terminis automàtics: es creen (si ja hi ha tràmits) o es retiren els futurs
    const terminis = await sincronitzaTerminisIniciativa(espaiId, ini.id).catch(() => 0);
    await auditParlament(perm, req, {
      action: "PARLAMENT_INICIATIVA_SEGUIR", resource: "ParlamentIniciativa", resourceId: ini.id,
      details: { numTram, seguida: `${ini.seguida}→${b.seguida}`, terminis },
    });
  }
  if (b.notes !== undefined) {
    await prisma.parlamentIniciativa.update({ where: { id: ini.id }, data: { notes: b.notes?.trim() || null } });
    await auditParlament(perm, req, {
      action: "PARLAMENT_INICIATIVA_UPDATE", resource: "ParlamentIniciativa", resourceId: ini.id,
      details: { numTram, camps: "notes" },
    });
  }
  return NextResponse.json({ ok: true });
}

/**
 * POST — actualitza la fitxa i els tràmits des de parlament.cat (una iniciativa,
 * a demanda). Com a molt un cop cada 2 minuts per iniciativa.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "iniciatives", "EDIT");
  if (!perm.ok) return perm.response;
  const numTram = slugATram(params.tram);
  if (!numTram) return errorResponse("Número de tramitació invàlid", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;
  const ini = await prisma.parlamentIniciativa.findFirst({ where: { espaiId, numTram }, select: { id: true, tramitsAt: true } });
  if (!ini) return errorResponse("Iniciativa no trobada", "NOT_FOUND", 404);
  if (ini.tramitsAt && Date.now() - ini.tramitsAt.getTime() < 2 * 60_000) {
    return errorResponse("S'ha actualitzat fa menys de 2 minuts; torna-ho a provar més tard", "RATE_LIMITED", 429);
  }
  try {
    const r = await actualitzaTramits(espaiId, ini.id, { signal: AbortSignal.timeout(90_000) });
    await auditParlament(perm, req, {
      action: "PARLAMENT_INICIATIVA_REFRESH", resource: "ParlamentIniciativa", resourceId: ini.id,
      details: { numTram, tramitsNous: r.nous, terminis: r.terminis },
    });
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    await auditParlament(perm, req, {
      action: "PARLAMENT_INICIATIVA_REFRESH", resource: "ParlamentIniciativa", resourceId: ini.id,
      details: { numTram }, outcome: "ERROR",
    });
    return errorResponse(`No s'ha pogut consultar parlament.cat: ${e instanceof Error ? e.message : "error"}`, "UPSTREAM_ERROR", 502);
  }
}
