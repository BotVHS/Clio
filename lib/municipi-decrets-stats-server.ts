/**
 * Estadístiques dels decrets agregades a la BD (SQL) — NOMÉS servidor.
 *
 * El tauler (GET /decrets/estadistiques) i la tendència general de la cerca IA
 * ja no carreguen tots els decrets (amb l'anàlisi JSON) a memòria: els comptes,
 * imports, alertes, fets, beneficiaris i tendències es calculen amb consultes
 * agregades (GROUP BY, jsonb_array_elements) i els passos finals (fusió de
 * variants d'escriptura, sèrie contínua, risc de fraccionament, ordenació) són
 * els mateixos de lib/municipi-decrets-stats.ts. Memòria acotada: els resultats
 * són agregats o tenen LIMIT.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { categoriaInfo, normalitzaText, TIPUS_ALERTA_LABEL, type TipusAlerta } from "./municipi-decrets-ia";
import {
  agregarMencions,
  fetsDeComptes,
  finestresTendencia,
  idxMes,
  isoDia,
  mesDeIdx,
  serieMensualDeComptes,
  tendenciesDeComptes,
  type CompteTendencia,
  type EstadistiquesDecrets,
  type GrupCompte,
  type MencioBeneficiari,
  type Tendencia,
} from "./municipi-decrets-stats";

export interface FiltreDecretsSql {
  desde?: Date | null;
  fins?: Date | null;
}

/** Dia YYYY-MM-DD → límits del filtre (inici del dia / final del dia, UTC). */
export function filtreDeDies(desde: string | null, fins: string | null): FiltreDecretsSql {
  return {
    desde: desde ? new Date(`${desde}T00:00:00.000Z`) : null,
    fins: fins ? new Date(`${fins}T23:59:59.999Z`) : null,
  };
}

/** WHERE comú (sobre l'àlies d de "MunicipiDecret"). */
export function whereDecrets(espaiId: string, f: FiltreDecretsSql = {}): Prisma.Sql {
  return Prisma.sql`d."espaiId" = ${espaiId}${f.desde ? Prisma.sql` AND d."data" >= ${f.desde}` : Prisma.empty}${
    f.fins ? Prisma.sql` AND d."data" <= ${f.fins}` : Prisma.empty
  }`;
}

/** Decret amb anàlisi IA vàlida (la mateixa condició que `analisiDe` / llegirAnalisi a la pràctica). */
export const ANALITZAT = Prisma.sql`d.ia IS NOT NULL AND d.ia->>'versio' = '1'`;

/** Import del decret: columna desnormalitzada o, si no, el de l'anàlisi. */
const EUROS = Prisma.sql`COALESCE(d."importTotal", CASE WHEN jsonb_typeof(d.ia->'importTotal') = 'number' THEN (d.ia->>'importTotal')::float8 END, 0)`;

const llista = (camp: string) =>
  Prisma.raw(`(CASE WHEN jsonb_typeof(d.ia->'${camp}') = 'array' THEN d.ia->'${camp}' ELSE '[]'::jsonb END)`);

const num = (v: unknown) => (v == null ? 0 : Number(v));
const arrod = (n: number) => Math.round(n * 100) / 100;

// ─── Agrupació per categoria ──────────────────────────────────────────────────

export async function grupsCategoriaSql(espaiId: string, f: FiltreDecretsSql = {}): Promise<GrupCompte[]> {
  const rows = await prisma.$queryRaw<Array<{ clau: string; n: number; euros: number | null }>>`
    SELECT COALESCE(d.categoria, d.ia->>'categoria', 'SENSE') AS clau, COUNT(*)::int AS n, SUM(${EUROS})::float8 AS euros
    FROM "MunicipiDecret" d
    WHERE ${whereDecrets(espaiId, f)} AND ${ANALITZAT}
    GROUP BY 1`;
  return rows
    .map((r) => {
      const c = categoriaInfo(r.clau === "SENSE" ? null : r.clau);
      return { clau: r.clau, label: c.label, n: num(r.n), euros: arrod(num(r.euros)), color: c.color };
    })
    .sort((a, b) => b.n - a.n);
}

// ─── Tendències ───────────────────────────────────────────────────────────────

export interface TendenciesSql {
  tendencies: Tendencia[];
  finestres: EstadistiquesDecrets["finestres"];
  /** Inici de la finestra recent (per filtrar-hi exemples o agrupacions) */
  iniciRecent: Date | null;
  /** Decrets analitzats dins del filtre */
  analitzats: number;
}

/**
 * Tendències de categories, temes i tipus de fet (últims `mesos` mesos fins al
 * decret analitzat més recent vs. els `mesos` anteriors), com calcularTendencies
 * però agregades a la BD.
 */
export async function tendenciesSql(espaiId: string, f: FiltreDecretsSql = {}, opts: { mesos?: number; minim?: number } = {}): Promise<TendenciesSql> {
  const mesos = opts.mesos ?? 3;
  const [ref] = await prisma.$queryRaw<Array<{ max: Date | null; n: number }>>`
    SELECT MAX(d."data") AS max, COUNT(*)::int AS n FROM "MunicipiDecret" d WHERE ${whereDecrets(espaiId, f)} AND ${ANALITZAT}`;
  if (!ref?.max) return { tendencies: [], finestres: null, iniciRecent: null, analitzats: num(ref?.n) };

  const refIdx = idxMes(isoDia(ref.max).slice(0, 7));
  const finestres = finestresTendencia(refIdx, mesos);
  const iniciAnterior = new Date(`${finestres.anterior[0]}-01T00:00:00.000Z`);
  const iniciRecent = new Date(`${finestres.recent[0]}-01T00:00:00.000Z`);
  const fi = new Date(`${mesDeIdx(refIdx + 1)}-01T00:00:00.000Z`);
  const where = Prisma.sql`${whereDecrets(espaiId, f)} AND ${ANALITZAT} AND d."data" >= ${iniciAnterior} AND d."data" < ${fi}`;
  const recent = Prisma.sql`(d."data" >= ${iniciRecent})`;

  const [cats, temes, fets] = await Promise.all([
    prisma.$queryRaw<Array<{ clau: string; recent: boolean; n: number }>>`
      SELECT COALESCE(d.categoria, d.ia->>'categoria') AS clau, ${recent} AS recent, COUNT(*)::int AS n
      FROM "MunicipiDecret" d WHERE ${where} AND COALESCE(d.categoria, d.ia->>'categoria') IS NOT NULL
      GROUP BY 1, 2`,
    // Temes de l'anàlisi (o temesPrincipals si l'anàlisi no en té); un decret compta un cop per tema
    prisma.$queryRaw<Array<{ clau: string; label: string; recent: boolean; n: number }>>`
      SELECT lower(t) AS clau, MIN(t) AS label, ${recent} AS recent, COUNT(DISTINCT d.id)::int AS n
      FROM "MunicipiDecret" d,
        jsonb_array_elements_text(CASE WHEN jsonb_typeof(d.ia->'temes') = 'array' AND jsonb_array_length(d.ia->'temes') > 0
                                       THEN d.ia->'temes' ELSE to_jsonb(d."temesPrincipals") END) t
      WHERE ${where} AND trim(t) <> ''
      GROUP BY 1, 3`,
    prisma.$queryRaw<Array<{ clau: string; label: string; recent: boolean; n: number }>>`
      SELECT lower(e->>'tipus') AS clau, MIN(e->>'tipus') AS label, ${recent} AS recent, COUNT(DISTINCT d.id)::int AS n
      FROM "MunicipiDecret" d, jsonb_array_elements(${llista("fets")}) e
      WHERE ${where} AND COALESCE(trim(e->>'tipus'), '') <> ''
      GROUP BY 1, 3`,
  ]);

  const comptes: CompteTendencia[] = [];
  const afegeix = (dimensio: CompteTendencia["dimensio"], clau: string, label: string, esRecent: boolean, n: number) =>
    comptes.push({ dimensio, clau, label, recent: esRecent ? n : 0, anterior: esRecent ? 0 : n });
  for (const r of cats) afegeix("categoria", r.clau, categoriaInfo(r.clau).label, r.recent, num(r.n));
  for (const r of temes) {
    const k = normalitzaText(r.label);
    if (k) afegeix("tema", k, r.label, r.recent, num(r.n));
  }
  for (const r of fets) {
    const k = normalitzaText(r.label);
    if (k) afegeix("fet", k, r.label, r.recent, num(r.n));
  }
  return { tendencies: tendenciesDeComptes(comptes, opts.minim ?? 3), finestres, iniciRecent, analitzats: num(ref.n) };
}

// ─── Beneficiaris ─────────────────────────────────────────────────────────────

const CLAU_SQL = Prisma.sql`COALESCE(NULLIF(upper(e->>'nif'), ''), lower(trim(e->>'nom')))`;

/**
 * Principals beneficiaris (persones jurídiques). 1) SQL: els `candidats`
 * claus (NIF o nom) amb més decrets; 2) SQL: les mencions només d'aquestes
 * claus; 3) agregació exacta (agregarMencions: fusió de variants del nom,
 * imports, contractes menors i risc de fraccionament).
 */
export async function topBeneficiarisSql(espaiId: string, f: FiltreDecretsSql = {}, max = 15, candidats = 300) {
  const where = Prisma.sql`${whereDecrets(espaiId, f)} AND ${ANALITZAT} AND COALESCE(e->>'tipus', '') <> 'PERSONA_FISICA' AND COALESCE(trim(e->>'nom'), '') <> ''`;
  const claus = await prisma.$queryRaw<Array<{ k: string }>>`
    SELECT ${CLAU_SQL} AS k
    FROM "MunicipiDecret" d, jsonb_array_elements(${llista("beneficiaris")}) e
    WHERE ${where}
    GROUP BY 1 ORDER BY COUNT(DISTINCT d.id) DESC LIMIT ${candidats}`;
  if (!claus.length) return [];
  const rows = await prisma.$queryRaw<
    Array<{ id: string; data: Date; menor: boolean | null; importIa: number | null; nb: number; nom: string; nif: string | null; tipus: string | null; euros: number | null }>
  >`
    SELECT d.id, d."data", (d.ia->>'contracteMenor') = 'true' AS menor,
      CASE WHEN jsonb_typeof(d.ia->'importTotal') = 'number' THEN (d.ia->>'importTotal')::float8 END AS "importIa",
      jsonb_array_length(${llista("beneficiaris")})::int AS nb,
      e->>'nom' AS nom, NULLIF(e->>'nif', '') AS nif, e->>'tipus' AS tipus,
      CASE WHEN jsonb_typeof(e->'euros') = 'number' THEN (e->>'euros')::float8 END AS euros
    FROM "MunicipiDecret" d, jsonb_array_elements(${llista("beneficiaris")}) e
    WHERE ${where} AND ${CLAU_SQL} = ANY(${claus.map((c) => c.k)}::text[])
    ORDER BY d."data" DESC, d.id`;
  const mencions: MencioBeneficiari[] = rows.map((r) => ({
    decretId: r.id, data: r.data, contracteMenor: !!r.menor, importTotal: r.importIa == null ? null : Number(r.importIa),
    numBeneficiaris: num(r.nb), nom: r.nom, nif: r.nif, tipus: r.tipus ?? "EMPRESA", euros: r.euros == null ? null : Number(r.euros),
  }));
  return agregarMencions(mencions).slice(0, max);
}

// ─── Tauler ───────────────────────────────────────────────────────────────────

/** Mateix contracte que calcularEstadistiques, agregat a la BD. */
export async function estadistiquesDecretsSql(espaiId: string, f: FiltreDecretsSql = {}): Promise<EstadistiquesDecrets> {
  const w = whereDecrets(espaiId, f);
  const [totals, perCategoria, perMes, topBeneficiaris, alertes, alertesPerTipus, rellevants, fets, tend] = await Promise.all([
    prisma.$queryRaw<Array<{ total: number; analitzats: number; importTotal: number | null; ambAlertes: number; menors: number; desde: Date | null; fins: Date | null; numAlertes: number | null }>>`
      SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE ${ANALITZAT})::int AS analitzats,
        COALESCE(SUM(d."importTotal"), 0)::float8 AS "importTotal",
        COUNT(*) FILTER (WHERE d."numAlertes" > 0)::int AS "ambAlertes",
        COUNT(*) FILTER (WHERE ${ANALITZAT} AND d.ia->>'contracteMenor' = 'true')::int AS menors,
        MIN(d."data") AS desde, MAX(d."data") AS fins,
        COALESCE(SUM(CASE WHEN ${ANALITZAT} THEN jsonb_array_length(${llista("alertes")}) ELSE 0 END), 0)::int AS "numAlertes"
      FROM "MunicipiDecret" d WHERE ${w}`,
    grupsCategoriaSql(espaiId, f),
    prisma.$queryRaw<Array<{ mes: string; n: number; euros: number | null }>>`
      SELECT to_char(d."data", 'YYYY-MM') AS mes, COUNT(*)::int AS n, SUM(${EUROS})::float8 AS euros
      FROM "MunicipiDecret" d WHERE ${w} GROUP BY 1`,
    topBeneficiarisSql(espaiId, f),
    prisma.$queryRaw<Array<{ id: string; titol: string; numero: string | null; data: Date; tipus: string | null; descripcio: string | null; gravetat: number }>>`
      SELECT d.id, d.titol, d.numero, d."data", e->>'tipus' AS tipus, e->>'descripcio' AS descripcio,
        (CASE WHEN jsonb_typeof(e->'gravetat') = 'number' THEN (e->>'gravetat')::numeric::int ELSE 1 END) AS gravetat
      FROM "MunicipiDecret" d, jsonb_array_elements(${llista("alertes")}) e
      WHERE ${w} AND ${ANALITZAT}
      ORDER BY gravetat DESC, d."data"::date DESC
      LIMIT 40`,
    prisma.$queryRaw<Array<{ tipus: string; n: number }>>`
      SELECT COALESCE(e->>'tipus', 'ALTRE') AS tipus, COUNT(*)::int AS n
      FROM "MunicipiDecret" d, jsonb_array_elements(${llista("alertes")}) e
      WHERE ${w} AND ${ANALITZAT} GROUP BY 1`,
    prisma.$queryRaw<Array<{ id: string; titol: string; numero: string | null; data: Date; categoria: string | null; rel: number; importTotal: number | null; numAlertes: number; motiu: string | null }>>`
      SELECT d.id, d.titol, d.numero, d."data", d.categoria,
        COALESCE(d.rellevancia, CASE WHEN jsonb_typeof(d.ia->'rellevancia') = 'number' THEN (d.ia->>'rellevancia')::numeric::int END, 0) AS rel,
        d."importTotal", d."numAlertes", d.ia->>'motiuRellevancia' AS motiu
      FROM "MunicipiDecret" d
      WHERE ${w} AND ${ANALITZAT}
        AND COALESCE(d.rellevancia, CASE WHEN jsonb_typeof(d.ia->'rellevancia') = 'number' THEN (d.ia->>'rellevancia')::numeric::int END, 0) >= 3
      ORDER BY COALESCE(d.rellevancia, 0) DESC, d."numAlertes" DESC, d."data"::date DESC
      LIMIT 10`,
    prisma.$queryRaw<Array<{ tipus: string; mes: string; n: number }>>`
      SELECT lower(e->>'tipus') AS tipus,
        CASE WHEN COALESCE(e->>'data', '') ~ '^[0-9]{4}-[0-9]{2}' THEN substr(e->>'data', 1, 7) ELSE to_char(d."data", 'YYYY-MM') END AS mes,
        COUNT(*)::int AS n
      FROM "MunicipiDecret" d, jsonb_array_elements(${llista("fets")}) e
      WHERE ${w} AND ${ANALITZAT} AND COALESCE(trim(e->>'tipus'), '') <> ''
      GROUP BY 1, 2`,
    tendenciesSql(espaiId, f),
  ]);

  const t = totals[0];
  return {
    total: num(t?.total),
    analitzats: num(t?.analitzats),
    importTotal: arrod(num(t?.importTotal)),
    numAlertes: num(t?.numAlertes),
    decretsAmbAlertes: num(t?.ambAlertes),
    contractesMenors: num(t?.menors),
    periode: { desde: t?.desde ? isoDia(t.desde) : null, fins: t?.fins ? isoDia(t.fins) : null },
    perCategoria,
    perMes: serieMensualDeComptes(perMes.map((r) => ({ mes: r.mes, n: num(r.n), euros: arrod(num(r.euros)) }))),
    topBeneficiaris,
    alertes: alertes.map((r) => ({
      decretId: r.id, titol: r.titol, numero: r.numero, data: isoDia(r.data),
      tipus: r.tipus ?? "ALTRE", label: TIPUS_ALERTA_LABEL[(r.tipus ?? "ALTRE") as TipusAlerta] ?? r.tipus ?? "Altres",
      descripcio: r.descripcio ?? "", gravetat: num(r.gravetat),
    })),
    alertesPerTipus: alertesPerTipus
      .map((r) => ({ clau: r.tipus, label: TIPUS_ALERTA_LABEL[r.tipus as TipusAlerta] ?? r.tipus, n: num(r.n), euros: 0 }))
      .sort((a, b) => b.n - a.n),
    rellevants: rellevants.map((r) => ({
      id: r.id, titol: r.titol, numero: r.numero, data: isoDia(r.data), categoria: r.categoria,
      rellevancia: num(r.rel), importTotal: r.importTotal == null ? null : Number(r.importTotal), numAlertes: num(r.numAlertes), motiu: r.motiu,
    })),
    fetsPerTipus: fetsDeComptes(fets.map((r) => ({ tipus: r.tipus, mes: r.mes, n: num(r.n) }))),
    tendencies: tend.tendencies.slice(0, 15),
    finestres: tend.finestres,
  };
}
