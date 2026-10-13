import { NextResponse, type NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { aData, auditAtles, cos, despresDeCanvi, guarda } from "@/lib/atles-api";
import { eleccioCrea } from "@/lib/atles-schemas";
import { vistaEleccio } from "@/lib/atles-vistes-eleccio";
import type { AtlesEleccionsLlista } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/** GET /api/atles/eleccions — totes les eleccions (activa primer). */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const files = await prisma.atlesEleccio.findMany({ include: { _count: { select: { candidatures: true } } }, orderBy: [{ activa: "desc" }, { data: "desc" }] });
  return NextResponse.json({ eleccions: files.map(vistaEleccio) } satisfies AtlesEleccionsLlista);
}

/** POST /api/atles/eleccions — nova elecció (configuració). */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles.configuracio", "EDIT");
  if (!g.ok) return g.response;
  const b = await cos(req, eleccioCrea);
  if (!b.ok) return b.response;
  const v = b.data;
  const e = await prisma.atlesEleccio.create({
    data: {
      tipus: v.tipus,
      nom: v.nom,
      data: aData(v.data)!,
      dataConvocatoria: aData(v.dataConvocatoria) ?? null,
      activa: v.activa ?? false,
      reglaParitat: (v.reglaParitat ?? undefined) as Prisma.InputJsonValue | undefined,
      calendari: (v.calendari ?? undefined) as Prisma.InputJsonValue | undefined,
      diadEleccioId: v.diadEleccioId ?? null,
      notes: v.notes ?? null,
    },
    include: { _count: { select: { candidatures: true } } },
  });
  await auditAtles(g.ctx, "ATLES_ELECCIO_CREATE", "AtlesEleccio", e.id, { tipus: v.tipus, nom: v.nom, data: v.data, activa: e.activa });
  await despresDeCanvi(g.ctx, []);
  return NextResponse.json(vistaEleccio(e), { status: 201 });
}
