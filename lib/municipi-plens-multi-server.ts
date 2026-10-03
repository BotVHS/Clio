/**
 * Anàlisi transversal (fase MULTI) — dades del servidor: indicadors calculats
 * per Clio (lib/municipi-plens-multi-calc.ts) a partir de la BD, versions,
 * cobertura i diferències entre versions. NOMÉS servidor.
 */

import { prisma } from "./prisma";
import { serialitzarGrup, serialitzarRegidor } from "./municipi-grups-db";
import { dataReferenciaPle, grupEnData, mapaDe, tornsEfectius, type Regidor } from "./municipi-grups";
import { periodeEfectiu, type PleTranscripcio } from "./municipi-plens";
import { calcularMulti, type CalculInput, type CalculMulti } from "./municipi-plens-multi-calc";
import { normalitzaMulti, type DiffKpi, type MotiuPendent, type MultiResponse, type VersioMulti } from "./municipi-plens-ia";

type Db = Pick<typeof prisma, "municipiPle" | "municipiGrup" | "municipiRegidor" | "municipiCompromis">;

// ─── Temps de paraula per ple (amb memòria cau) ──────────────────────────────

/**
 * Llegir i atribuir la transcripció és car: es desa el resultat per ple i es
 * reaprofita mentre el ple no canviï (`updatedAt`) i el consistori tampoc.
 */
const CAU_SEGONS = new Map<string, { clau: string; perRegidor: Record<string, number>; perGrup: Record<string, number> }>();
const CAU_MAX = 2000;

async function segonsDePlens(
  db: Db,
  plens: Array<{ id: string; updatedAt: Date; dataPle: Date | null; periodeAny: number | null; periodeMes: number | null }>,
  regidors: Regidor[],
  versioConsistori: string
): Promise<Map<string, { perRegidor: Record<string, number>; perGrup: Record<string, number> }>> {
  const out = new Map<string, { perRegidor: Record<string, number>; perGrup: Record<string, number> }>();
  const falten: string[] = [];
  for (const p of plens) {
    const c = CAU_SEGONS.get(p.id);
    if (c && c.clau === `${p.updatedAt.getTime()}|${versioConsistori}`) out.set(p.id, c);
    else falten.push(p.id);
  }
  const regPerId = new Map(regidors.map((r) => [r.id, r]));
  // Per lots, per no carregar totes les transcripcions alhora
  for (let i = 0; i < falten.length; i += 20) {
    const lot = await db.municipiPle.findMany({
      where: { id: { in: falten.slice(i, i + 20) } },
      select: { id: true, updatedAt: true, dataPle: true, periodeAny: true, periodeMes: true, transcripcio: true, parlantsRegidors: true, segmentsRegidors: true },
    });
    for (const p of lot) {
      const perRegidor: Record<string, number> = {};
      const perGrup: Record<string, number> = {};
      const t = p.transcripcio as unknown as PleTranscripcio | null;
      if (t?.segments?.length) {
        const dataPle = p.dataPle?.toISOString() ?? null;
        const periode = periodeEfectiu({ periodeAny: p.periodeAny, periodeMes: p.periodeMes, dataPle });
        const ref = dataReferenciaPle({ dataPle, periodeAny: periode?.any, periodeMes: periode?.mes });
        for (const x of tornsEfectius(t.segments, mapaDe(p.parlantsRegidors), mapaDe(p.segmentsRegidors))) {
          const r = x.regidorId ? regPerId.get(x.regidorId) : undefined;
          if (!r) continue;
          const d = Math.max(0, x.end - x.start);
          perRegidor[r.id] = (perRegidor[r.id] ?? 0) + d;
          const g = grupEnData(r, ref);
          if (g) perGrup[g] = (perGrup[g] ?? 0) + d;
        }
      }
      const v = { clau: `${p.updatedAt.getTime()}|${versioConsistori}`, perRegidor, perGrup };
      if (CAU_SEGONS.size >= CAU_MAX) CAU_SEGONS.delete(CAU_SEGONS.keys().next().value as string);
      CAU_SEGONS.set(p.id, v);
      out.set(p.id, v);
    }
  }
  return out;
}

// ─── Entrada del càlcul ───────────────────────────────────────────────────────

export interface DadesTransversal {
  input: CalculInput;
  /** Tots els plens transcrits (per a la cobertura) */
  plens: Array<{ id: string; titol: string | null; dataPle: string | null; teAnalisi: boolean; analisiAt: Date | null }>;
  grupPropiId: string | null;
}

export async function carregarDadesTransversal(espaiId: string, db: Db = prisma): Promise<DadesTransversal> {
  const [grups, regidorsRaw, plens, compromisos] = await Promise.all([
    db.municipiGrup.findMany({ where: { espaiId }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] }),
    db.municipiRegidor.findMany({ where: { espaiId }, include: { adscripcions: true } }),
    db.municipiPle.findMany({
      where: { espaiId, estat: "COMPLETAT" },
      take: 1000,
      orderBy: [{ periodeAny: "asc" }, { periodeMes: "asc" }, { dataPle: "asc" }],
      select: {
        id: true, titol: true, dataPle: true, periodeAny: true, periodeMes: true, analisi: true, analisiAt: true, updatedAt: true,
        documents: { where: { tipus: "ACTA" }, select: { id: true }, take: 1 },
      },
    }),
    db.municipiCompromis.findMany({ where: { espaiId }, include: { ple: { select: { dataPle: true } } }, orderBy: { numero: "asc" } }),
  ]);
  const grupsDto = grups.map(serialitzarGrup);
  const regidors = regidorsRaw.map(serialitzarRegidor);
  const versioConsistori = [
    ...regidorsRaw.map((r) => r.updatedAt.getTime()),
    ...regidorsRaw.flatMap((r) => r.adscripcions.map((a) => a.createdAt.getTime())),
  ].reduce((a, b) => Math.max(a, b), 0);
  const ambAnalisi = plens.filter((p) => p.analisi != null);
  const segons = await segonsDePlens(db, ambAnalisi, regidors, `${regidorsRaw.length}:${versioConsistori}`);

  return {
    grupPropiId: grupsDto.find((g) => g.propi)?.id ?? null,
    plens: plens.map((p) => ({ id: p.id, titol: p.titol, dataPle: p.dataPle?.toISOString() ?? null, teAnalisi: p.analisi != null, analisiAt: p.analisiAt })),
    input: {
      grups: grupsDto.map((g) => ({ id: g.id, nom: g.nom, sigles: g.sigles, govern: g.govern, propi: g.propi })),
      regidors,
      plens: plens.map((p) => ({
        id: p.id,
        titol: p.titol,
        dataPle: p.dataPle?.toISOString() ?? null,
        periodeAny: p.periodeAny,
        periodeMes: p.periodeMes,
        analisi: p.analisi,
        teActa: p.documents.length > 0,
        segonsPerRegidor: segons.get(p.id)?.perRegidor ?? null,
        segonsPerGrup: segons.get(p.id)?.perGrup ?? null,
      })),
      compromisos: compromisos.map((c) => ({
        id: c.id, numero: c.numero, text: c.text, pleId: c.pleId, grupId: c.grupId, autorRegidorId: c.autorRegidorId, estat: c.estat,
        dataPrevista: c.dataPrevista?.toISOString().slice(0, 10) ?? null, dataCompromis: c.ple.dataPle?.toISOString() ?? null,
      })),
    },
  };
}

/** Indicadors de Clio ara mateix per a un municipi. */
export async function calcularMultiEspai(espaiId: string): Promise<CalculMulti> {
  return calcularMulti((await carregarDadesTransversal(espaiId)).input);
}

// ─── Cobertura ───────────────────────────────────────────────────────────────

export function coberturaDe(
  plens: DadesTransversal["plens"],
  pleIdsInclosos: string[],
  acceptadaAt: Date | null
): MultiResponse["cobertura"] {
  const inclosos = new Set(pleIdsInclosos);
  const pendents: MultiResponse["cobertura"]["pendents"] = [];
  let n = 0;
  for (const p of plens) {
    let motiu: MotiuPendent | null = null;
    if (inclosos.has(p.id)) {
      n++;
      if (p.teAnalisi && acceptadaAt && p.analisiAt && p.analisiAt > acceptadaAt) motiu = "REANALITZAT";
    } else motiu = p.teAnalisi ? "NOU" : "SENSE_ANALISI";
    if (motiu) pendents.push({ pleId: p.id, titol: p.titol, dataPle: p.dataPle, motiu });
  }
  return { total: plens.length, inclosos: n, pendents };
}

// ─── Versions i diferències ──────────────────────────────────────────────────

function calculDe(raw: unknown): CalculMulti | null {
  return raw && typeof raw === "object" && Array.isArray((raw as CalculMulti).kpis) ? (raw as CalculMulti) : null;
}

/**
 * Transversal vigent (o la versió `propostaId`), normalitzada a v2, amb la
 * cobertura, les versions, els indicadors de Clio en directe i congelats, la
 * diferència amb la versió anterior i l'evolució de cada indicador.
 */
export async function multiVigent(espaiId: string, propostaId?: string | null): Promise<MultiResponse> {
  const [versionsRaw, dades] = await Promise.all([
    prisma.municipiAnalisiProposta.findMany({
      where: { espaiId, fase: "MULTI", estat: { in: ["ACCEPTADA", "SUBSTITUIDA"] }, revisatAt: { not: null } },
      orderBy: { revisatAt: "asc" },
      take: 200,
      select: { id: true, estat: true, revisatAt: true, model: true, contingut: true, calculat: true },
    }),
    carregarDadesTransversal(espaiId),
  ]);
  const calcul = calcularMulti(dades.input);
  const versions = versionsRaw.map((v) => ({ ...v, norm: normalitzaMulti(v.contingut) }));
  const vigentIdx = (() => {
    for (let i = versions.length - 1; i >= 0; i--) if (versions[i].estat === "ACCEPTADA") return i;
    return versions.length - 1;
  })();
  const triadaIdx = propostaId ? versions.findIndex((v) => v.id === propostaId) : vigentIdx;
  const idx = triadaIdx >= 0 ? triadaIdx : vigentIdx;
  const sel = idx >= 0 ? versions[idx] : null;
  const prev = idx > 0 ? versions[idx - 1] : null;
  const esVigent = idx === vigentIdx;

  const llistaVersions: VersioMulti[] = versions
    .map((v, i) => ({
      propostaId: v.id,
      acceptadaAt: v.revisatAt?.toISOString() ?? null,
      nPlens: v.norm?.analisi.pleIds.length ?? 0,
      model: v.model,
      titular: v.norm?.analisi.titular || null,
      vigent: i === vigentIdx,
    }))
    .reverse();

  // Evolució de cada indicador entre versions (IA i Clio)
  const evolucioKpis: MultiResponse["evolucioKpis"] = {};
  const afegeix = (clau: string, propostaId: string, acceptadaAt: string | null, valor: number) => {
    if (!Number.isFinite(valor)) return;
    (evolucioKpis[clau] ??= []).push({ propostaId, acceptadaAt, valor });
  };
  for (const v of versions) {
    const at = v.revisatAt?.toISOString() ?? null;
    for (const k of v.norm?.analisi.kpis ?? []) afegeix(k.clau, v.id, at, k.valor);
    for (const k of calculDe(v.calculat)?.kpis ?? []) afegeix(`clio:${k.clau}`, v.id, at, k.valor);
  }
  // Punt «ara» dels indicadors de Clio (la transversal evoluciona entre versions)
  for (const k of calcul.kpis) afegeix(`clio:${k.clau}`, "ara", calcul.generatAt, k.valor);

  let diff: MultiResponse["diff"] = null;
  if (sel?.norm) {
    const a = sel.norm.analisi;
    const kpis: DiffKpi[] = [];
    const prevKpis = new Map((prev?.norm?.analisi.kpis ?? []).map((k) => [k.clau, k]));
    for (const k of a.kpis) {
      const ab = prevKpis.get(k.clau)?.valor ?? null;
      kpis.push({ clau: k.clau, titol: k.titol, abans: ab, ara: k.valor, delta: ab == null ? null : Math.round((k.valor - ab) * 100) / 100, origen: "IA", sentitBo: k.sentitBo, unitat: k.unitat });
    }
    const araClio = esVigent ? calcul : calculDe(sel.calculat);
    const abansClio = prev ? calculDe(prev.calculat) : null;
    if (araClio) {
      const ab = new Map((abansClio?.kpis ?? []).map((k) => [k.clau, k.valor]));
      for (const k of araClio.kpis) {
        const v = ab.has(k.clau) ? ab.get(k.clau)! : null;
        kpis.push({ clau: `clio:${k.clau}`, titol: k.titol, abans: v, ara: k.valor, delta: v == null ? null : Math.round((k.valor - v) * 100) / 100, origen: "CLIO", sentitBo: k.sentitBo, unitat: k.unitat });
      }
    }
    const prevPlens = new Set(prev?.norm?.analisi.pleIds ?? []);
    diff = {
      anteriorPropostaId: prev?.id ?? null,
      anteriorAcceptadaAt: prev?.revisatAt?.toISOString() ?? null,
      plensNous: prev ? a.pleIds.filter((p) => !prevPlens.has(p)) : a.base.pleIdsNous.length ? a.base.pleIdsNous : a.pleIds,
      kpis,
      verificacionsAplicades: a.verificacionsCompromisos.length,
    };
  }

  return {
    vigent: sel?.norm?.analisi ?? null,
    v1: sel?.norm?.v1 ?? false,
    acceptadaAt: sel?.revisatAt?.toISOString() ?? null,
    propostaId: sel?.id ?? null,
    esVigent,
    versions: llistaVersions,
    cobertura: coberturaDe(dades.plens, sel?.norm?.analisi.pleIds ?? [], sel?.revisatAt ?? null),
    calcul,
    calculVersio: sel ? calculDe(sel.calculat) : null,
    diff,
    evolucioKpis,
    grupPropiId: dades.grupPropiId,
    regidorsPropisIds: calcul.regidorsPropisIds,
  };
}
