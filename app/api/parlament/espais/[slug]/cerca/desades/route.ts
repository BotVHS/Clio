import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { MODES_CERCA } from "@/lib/parlament-cerca-core";

type Params = { params: { slug: string } };

const MAX_DESADES = 50;

/** GET — cerques desades de l'usuari en aquest espai. */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "cerca.veure");
  if (!perm.ok) return perm.response;
  const desades = await prisma.parlamentCercaDesada.findMany({
    where: { espaiId: perm.access.espai.id, userId: perm.session.user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, nom: true, q: true, mode: true, filtres: true, createdAt: true },
  });
  return NextResponse.json({ desades });
}

const postSchema = z.object({
  nom: z.string().trim().min(1).max(120),
  q: z.string().max(500),
  mode: z.enum(MODES_CERCA as unknown as [string, ...string[]]).default("hibrid"),
  filtres: z.record(z.string(), z.union([z.string().max(400), z.array(z.string().max(60)).max(30), z.null()])).optional(),
});

/** POST { nom, q, mode, filtres } — desa una cerca (personal). */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "cerca.veure");
  if (!perm.ok) return perm.response;
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;
  const userId = perm.session.user.id;
  if ((await prisma.parlamentCercaDesada.count({ where: { espaiId, userId } })) >= MAX_DESADES) {
    return errorResponse(`Com a màxim ${MAX_DESADES} cerques desades`, "CONFLICT", 409);
  }
  const d = await prisma.parlamentCercaDesada.create({
    data: { espaiId, userId, nom: parsed.data.nom, q: parsed.data.q, mode: parsed.data.mode, filtres: (parsed.data.filtres ?? Prisma.DbNull) as Prisma.InputJsonValue },
    select: { id: true, nom: true, q: true, mode: true, filtres: true, createdAt: true },
  });
  await auditParlament(perm, req, { action: "PARLAMENT_CERCA_DESADA_CREATE", resource: "ParlamentCercaDesada", resourceId: d.id });
  return NextResponse.json(d, { status: 201 });
}
