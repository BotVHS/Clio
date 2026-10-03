import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { llegirAnalisi } from "@/lib/municipi-decrets-ia";
import { clauNomBeneficiari, sqlClauNomBeneficiari } from "@/lib/municipi-decrets-stats";
import type { DecretBeneficiariComu, DecretVei } from "@/lib/types";
import { errorResponse } from "@/lib/api-utils";
import { analisiSenseCorpus, currentMunicipiUser, potVeureCorpusClio, requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

type Params = { params: { slug: string; id: string } };

const SEL_VEI = { id: true, numero: true, titol: true, data: true } as const;

/** Decrets anterior i següent de l'espai (per data i, a igualtat, per id). */
async function veinsDecret(espaiId: string, d: { id: string; data: Date }): Promise<{ anterior: DecretVei | null; seguent: DecretVei | null }> {
  const [anterior, seguent] = await Promise.all([
    prisma.municipiDecret.findFirst({
      where: { espaiId, OR: [{ data: { lt: d.data } }, { data: d.data, id: { lt: d.id } }] },
      orderBy: [{ data: "desc" }, { id: "desc" }],
      select: SEL_VEI,
    }),
    prisma.municipiDecret.findFirst({
      where: { espaiId, OR: [{ data: { gt: d.data } }, { data: d.data, id: { gt: d.id } }] },
      orderBy: [{ data: "asc" }, { id: "asc" }],
      select: SEL_VEI,
    }),
  ]);
  return { anterior, seguent };
}

const SQL_CLAU_NOM = Prisma.raw(sqlClauNomBeneficiari("e->>'nom'"));

/**
 * Fins a 20 decrets més de l'espai amb algun beneficiari en comú (persones
 * jurídiques): mateix NIF o, si no, mateix nom normalitzat. Consulta acotada
 * sobre el JSON de l'anàlisi IA.
 */
async function decretsMateixBeneficiari(espaiId: string, id: string, ia: unknown): Promise<DecretBeneficiariComu[]> {
  const a = llegirAnalisi(ia);
  if (!a) return [];
  const juridics = a.beneficiaris.filter((b) => b.tipus !== "PERSONA_FISICA");
  const nifs = Array.from(new Set(juridics.map((b) => b.nif?.toUpperCase()).filter((x): x is string => !!x)));
  const noms = Array.from(new Set(juridics.filter((b) => !b.nif).map((b) => clauNomBeneficiari(b.nom)).filter((x) => x.length >= 4)));
  if (!nifs.length && !noms.length) return [];
  const rows = await prisma.$queryRaw<Array<{ id: string; numero: string | null; titol: string; data: Date; importTotal: number | null; contracteMenor: boolean }>>`
    SELECT d.id, d.numero, d.titol, d."data", d."importTotal", COALESCE(d.ia->>'contracteMenor' = 'true', false) AS "contracteMenor"
    FROM "MunicipiDecret" d
    WHERE d."espaiId" = ${espaiId} AND d.id <> ${id}
      AND d.ia IS NOT NULL AND jsonb_typeof(d.ia->'beneficiaris') = 'array'
      AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(d.ia->'beneficiaris') e
        WHERE COALESCE(e->>'tipus', '') <> 'PERSONA_FISICA'
          AND (upper(COALESCE(e->>'nif', '')) = ANY(${nifs}::text[]) OR (COALESCE(e->>'nif', '') = '' AND ${SQL_CLAU_NOM} = ANY(${noms}::text[])))
      )
    ORDER BY d."data" DESC, d.id DESC
    LIMIT 20`;
  return rows.map((r) => ({ ...r, importTotal: r.importTotal == null ? null : Number(r.importTotal) }));
}

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "VIEW");
  if (!perm.ok) return perm.response;

  const decret = await prisma.municipiDecret.findFirst({
    where: { id: params.id, espaiId: perm.access.espai.id },
    include: { autor: { select: { id: true, name: true } } },
  });

  if (!decret) return errorResponse("No trobat", "NOT_FOUND", 404);
  // El vector d'embedding (milers de nombres) no el necessita el client
  const { embedding: _embedding, ...decretSenseVector } = decret;
  void _embedding;

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_DECRET_VIEW", resource: "MunicipiDecret", resourceId: params.id,
    details: { espaiId: perm.access.espai.id },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  const espaiId = perm.access.espai.id;
  const [veins, mateixBeneficiari] = await Promise.all([
    veinsDecret(espaiId, decret),
    decretsMateixBeneficiari(espaiId, decret.id, decret.ia).catch(() => [] as DecretBeneficiariComu[]),
  ]);

  // La síntesi i les cites de l'Analista provenen del corpus de Clio
  const veuCorpus = await potVeureCorpusClio(await currentMunicipiUser(perm.session));
  const base = veuCorpus ? decretSenseVector : { ...decretSenseVector, analisi: analisiSenseCorpus(decret.analisi) };
  return NextResponse.json({ ...base, veins, mateixBeneficiari });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "decrets.eliminar", "EDIT");
  if (!perm.ok) return perm.response;

  const decret = await prisma.municipiDecret.findFirst({ where: { id: params.id, espaiId: perm.access.espai.id } });
  if (!decret) return errorResponse("No trobat", "NOT_FOUND", 404);

  await prisma.municipiDecret.delete({ where: { id: params.id } });
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_DECRET_DELETE", resource: "MunicipiDecret", resourceId: params.id,
    details: { espaiId: perm.access.espai.id },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
