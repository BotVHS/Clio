/**
 * GET /api/dia-d/eleccions/[id]/actes — cua d'actes (diad.actes VIEW).
 * Filtres: estat (llista separada per comes), municipiIne, mesaId, limit, cursor.
 */
import { NextRequest } from "next/server";
import type { DiaDEstatActa, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { carregaEleccio, json, noTrobat } from "@/lib/diad";
import { actaResum, includeActa } from "@/lib/diad-actes";
import { DIAD_ENUMS, type ActesResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.actes", "VIEW");
  if (!perm.ok) return perm.response;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const sp = req.nextUrl.searchParams;
  const where: Prisma.DiaDActaWhereInput = { mesa: { eleccioId: e.id } };
  const estats = (sp.get("estat") ?? "").split(",").filter((x): x is DiaDEstatActa => (DIAD_ENUMS.estatActa as readonly string[]).includes(x));
  if (estats.length) where.estat = { in: estats };
  if (sp.get("mesaId")) where.mesaId = sp.get("mesaId")!;
  if (sp.get("municipiIne")) where.mesa = { eleccioId: e.id, municipiIne: sp.get("municipiIne")! };
  const limit = Math.min(Math.max(Number(sp.get("limit")) || 100, 1), 500);
  const cursor = sp.get("cursor");
  const [rows, total, perEstat, meses, mesesAmbActa] = await Promise.all([
    prisma.diaDActa.findMany({ where, include: includeActa, orderBy: [{ updatedAt: "desc" }, { id: "asc" }], take: limit + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) }),
    prisma.diaDActa.count({ where }),
    prisma.diaDActa.groupBy({ by: ["estat"], where: { mesa: { eleccioId: e.id } }, _count: { _all: true } }),
    prisma.diaDMesa.count({ where: { eleccioId: e.id } }),
    prisma.diaDMesa.count({ where: { eleccioId: e.id, actes: { some: {} } } }),
  ]);
  const pagina = rows.slice(0, limit);
  const resum = Object.fromEntries(DIAD_ENUMS.estatActa.map((s) => [s, perEstat.find((g) => g.estat === s)?._count._all ?? 0])) as ActesResposta["resum"];
  resum.meses = meses;
  resum.mesesAmbActa = mesesAmbActa;
  return json<ActesResposta>({ items: pagina.map(actaResum), seguent: rows.length > limit ? pagina[pagina.length - 1].id : null, total, resum });
}
