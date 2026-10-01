import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import {
  dadesRegidor, diaUtc, reatribuirTorns, REGIDOR_INCLUDE, relleuSchema, serialitzarRegidor, tancarTramActual,
} from "@/lib/municipi-grups-db";
import type { RelleuResponse } from "@/lib/municipi-grups";

type Params = { params: { slug: string; id: string } };

/**
 * Relleu d'acta: el regidor `id` la deixa en `data` i l'agafa un altre (existent
 * o nou). Tots dos queden vinculats (substitueixId) i, per defecte, els torns
 * de plens anteriors a la data que s'havien assignat al substitut passen al
 * regidor que deixa l'acta.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const parsed = relleuSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const data = diaUtc(d.data);

  const sortint = await prisma.municipiRegidor.findFirst({ where: { id: params.id, espaiId } });
  if (!sortint) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (sortint.dataAlta && data <= sortint.dataAlta) return errorResponse("La data del relleu ha de ser posterior a la presa de possessió", "VALIDATION_ERROR", 400);
  if (d.substitutId && d.substitut) return errorResponse("Indica un substitut existent o un de nou, no tots dos", "VALIDATION_ERROR", 400);
  if (d.substitutId === sortint.id) return errorResponse("Un regidor no es pot substituir a si mateix", "VALIDATION_ERROR", 400);
  if (d.substitutId && !(await prisma.municipiRegidor.count({ where: { id: d.substitutId, espaiId } }))) {
    return errorResponse("Substitut no vàlid", "VALIDATION_ERROR", 400);
  }
  const grupSubstitut = d.substitut?.grupId !== undefined ? d.substitut.grupId : sortint.noAdscrit ? null : sortint.grupId;
  if (grupSubstitut && !(await prisma.municipiGrup.count({ where: { id: grupSubstitut, espaiId } }))) {
    return errorResponse("Grup no vàlid", "VALIDATION_ERROR", 400);
  }

  const result = await prisma.$transaction(async (tx) => {
    await tancarTramActual(tx, sortint, data);
    const s = await tx.municipiRegidor.update({
      where: { id: sortint.id },
      data: { dataBaixa: data, motiuBaixa: d.motiu ?? "Renúncia a l'acta", actiu: false, portaveu: false },
      include: REGIDOR_INCLUDE,
    });

    let entrantId: string | null = null;
    if (d.substitutId) {
      const e = await tx.municipiRegidor.findUniqueOrThrow({ where: { id: d.substitutId } });
      await tx.municipiRegidor.update({
        where: { id: e.id },
        data: { substitueixId: sortint.id, dataAlta: e.dataAlta ?? data, actiu: true, dataBaixa: null },
      });
      entrantId = e.id;
    } else if (d.substitut) {
      const e = await tx.municipiRegidor.create({
        data: {
          ...dadesRegidor(d.substitut),
          // L'acta és del grup: per defecte, el substitut entra al grup del regidor sortint
          grupId: grupSubstitut,
          noAdscrit: false,
          rol: d.substitut.rol ?? "REGIDOR",
          espaiId,
          substitueixId: sortint.id,
          dataAlta: data,
          ordre: d.substitut.ordre ?? sortint.ordre,
        },
      });
      entrantId = e.id;
    }

    const reatribuits =
      entrantId && d.reatribuirAnteriors !== false
        ? await reatribuirTorns(tx, espaiId, entrantId, sortint.id, data)
        : { plens: 0, segments: 0 };
    const entrant = entrantId ? await tx.municipiRegidor.findUnique({ where: { id: entrantId }, include: REGIDOR_INCLUDE }) : null;
    return { s, entrant, reatribuits };
  });

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_REGIDOR_RELLEU", resource: "MunicipiRegidor", resourceId: sortint.id,
    details: { espaiId, data: d.data, entrantId: result.entrant?.id ?? null, reatribuits: result.reatribuits },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  const body: RelleuResponse = {
    sortint: serialitzarRegidor(result.s),
    entrant: result.entrant ? serialitzarRegidor(result.entrant) : null,
    reatribuits: result.reatribuits,
  };
  return NextResponse.json(body);
}
