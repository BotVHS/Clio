/**
 * Estadístiques dels decrets d'alcaldia a partir de l'anàlisi IA — part pura
 * (sense BD): comptes per categoria i per mes, imports, beneficiaris amb risc
 * de fraccionament, alertes, fets i tendències (últims 3 mesos vs. els 3
 * anteriors). Ho fan servir el tauler (GET /decrets/estadistiques) i la cerca IA.
 *
 * Sobre conjunts acotats (els decrets verificats d'una cerca) s'agrega en
 * memòria; per a l'espai sencer, municipi-decrets-stats-server.ts agrega amb
 * SQL i fa servir els mateixos passos finals d'aquí (serieMensualDeComptes,
 * tendenciesDeComptes, agregarMencions…), així els resultats coincideixen.
 */

import { categoriaInfo, normalitzaText, TIPUS_ALERTA_LABEL, type AnalisiDecretIA, type TipusAlerta } from "./municipi-decrets-ia";

export interface FilaDecret {
  id: string;
  titol: string;
  numero: string | null;
  data: Date | string;
  categoria: string | null;
  importTotal: number | null;
  rellevancia: number | null;
  numAlertes: number;
  temesPrincipals: string[];
  ia: AnalisiDecretIA | null;
}

export interface GrupCompte {
  clau: string;
  label: string;
  n: number;
  euros: number;
  color?: string;
}

export interface BeneficiariAgregat {
  clau: string;
  nom: string;
  nif: string | null;
  tipus: string;
  n: number;
  euros: number;
  contractesMenors: number;
  eurosMenors: number;
  /** ≥3 contractes menors en 12 mesos, o ≥2 que sumen més de 15.000 € */
  riscFraccionament: boolean;
  darrera: string;
  decretIds: string[];
}

export interface AlertaLlista {
  decretId: string;
  titol: string;
  numero: string | null;
  data: string;
  tipus: string;
  label: string;
  descripcio: string;
  gravetat: number;
}

export interface Tendencia {
  dimensio: "categoria" | "tema" | "fet";
  clau: string;
  label: string;
  recent: number;
  anterior: number;
  delta: number;
  /** Variació relativa (1 = +100 %); null si abans no n'hi havia cap */
  creixement: number | null;
}

export interface FetsPerTipus {
  tipus: string;
  n: number;
  perMes: { mes: string; n: number }[];
}

export interface EstadistiquesDecrets {
  total: number;
  analitzats: number;
  importTotal: number;
  numAlertes: number;
  decretsAmbAlertes: number;
  contractesMenors: number;
  periode: { desde: string | null; fins: string | null };
  perCategoria: GrupCompte[];
  perMes: { mes: string; n: number; euros: number }[];
  topBeneficiaris: BeneficiariAgregat[];
  alertes: AlertaLlista[];
  alertesPerTipus: GrupCompte[];
  rellevants: {
    id: string; titol: string; numero: string | null; data: string; categoria: string | null;
    rellevancia: number; importTotal: number | null; numAlertes: number; motiu: string | null;
  }[];
  fetsPerTipus: FetsPerTipus[];
  tendencies: Tendencia[];
  /** Finestres de la tendència (YYYY-MM) */
  finestres: { recent: [string, string]; anterior: [string, string] } | null;
}

// ─── Utilitats de dates ───────────────────────────────────────────────────────

export function isoDia(d: Date | string): string {
  return (typeof d === "string" ? d : d.toISOString()).slice(0, 10);
}

export function mesDe(d: Date | string): string {
  return isoDia(d).slice(0, 7);
}

export function idxMes(mes: string): number {
  return parseInt(mes.slice(0, 4), 10) * 12 + (parseInt(mes.slice(5, 7), 10) - 1);
}

export function mesDeIdx(i: number): string {
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

export function trimestreDe(d: Date | string): string {
  const m = mesDe(d);
  return `${m.slice(0, 4)}-T${Math.floor((parseInt(m.slice(5, 7), 10) - 1) / 3) + 1}`;
}

const MESOS_CURTS = ["gen", "febr", "març", "abr", "maig", "juny", "jul", "ag", "set", "oct", "nov", "des"];

export function labelMes(mes: string): string {
  const m = parseInt(mes.slice(5, 7), 10);
  return `${MESOS_CURTS[m - 1] ?? mes.slice(5, 7)} ${mes.slice(2, 4)}`;
}

const arrod = (n: number) => Math.round(n * 100) / 100;

// ─── Beneficiaris ─────────────────────────────────────────────────────────────

/** Clau d'agrupació d'un beneficiari: NIF si n'hi ha; si no, el nom sense forma jurídica. */
export function clauBeneficiari(b: { nom: string; nif: string | null }): string {
  if (b.nif) return b.nif.toUpperCase();
  return normalitzaText(b.nom)
    .replace(/[.,]/g, "")
    .replace(/\b(s ?l ?u?|s ?a ?u?|s ?c ?c ?l|slp|scp|coop)\b\.?$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Risc de fraccionament: finestra mòbil de 12 mesos sobre els contractes menors. */
export function riscFraccionament(menors: { data: string; euros: number }[]): boolean {
  const v = [...menors].sort((a, b) => a.data.localeCompare(b.data));
  for (let i = 0; i < v.length; i++) {
    const limit = idxMes(mesDe(v[i].data)) + 12;
    let n = 0;
    let suma = 0;
    for (let j = i; j < v.length && idxMes(mesDe(v[j].data)) < limit; j++) {
      n++;
      suma += v[j].euros;
    }
    if (n >= 3 || (n >= 2 && suma > 15_000)) return true;
  }
  return false;
}

/** Una menció d'un beneficiari en un decret (una fila per decret i beneficiari). */
export interface MencioBeneficiari {
  decretId: string;
  data: Date | string;
  contracteMenor: boolean;
  /** importTotal de l'anàlisi del decret */
  importTotal: number | null;
  /** Beneficiaris del decret (per repartir l'import si n'hi ha un de sol) */
  numBeneficiaris: number;
  nom: string;
  nif: string | null;
  tipus: string;
  euros: number | null;
}

export function mencionsBeneficiaris(rows: FilaDecret[]): MencioBeneficiari[] {
  const out: MencioBeneficiari[] = [];
  for (const r of rows) {
    const a = r.ia;
    if (!a) continue;
    for (const b of a.beneficiaris) {
      out.push({
        decretId: r.id, data: r.data, contracteMenor: a.contracteMenor, importTotal: a.importTotal,
        numBeneficiaris: a.beneficiaris.length, nom: b.nom, nif: b.nif, tipus: b.tipus, euros: b.euros,
      });
    }
  }
  return out;
}

/** Agrega mencions de beneficiaris (en l'ordre rebut: el primer nom vist és el que es mostra). */
export function agregarMencions(mencions: MencioBeneficiari[]): BeneficiariAgregat[] {
  const map = new Map<string, BeneficiariAgregat & { menors: { data: string; euros: number }[] }>();
  const vistos = new Set<string>();
  for (const m of mencions) {
    if (m.tipus === "PERSONA_FISICA") continue; // privacitat
    const clau = clauBeneficiari(m);
    if (!clau) continue;
    const kv = `${m.decretId}\u0000${clau}`;
    if (vistos.has(kv)) continue;
    vistos.add(kv);
    const dia = isoDia(m.data);
    const euros = m.euros ?? (m.numBeneficiaris === 1 ? m.importTotal ?? 0 : 0);
    let g = map.get(clau);
    if (!g) {
      g = { clau, nom: m.nom, nif: m.nif, tipus: m.tipus, n: 0, euros: 0, contractesMenors: 0, eurosMenors: 0, riscFraccionament: false, darrera: dia, decretIds: [], menors: [] };
      map.set(clau, g);
    }
    g.n++;
    g.euros += euros;
    if (!g.nif && m.nif) g.nif = m.nif;
    if (dia > g.darrera) g.darrera = dia;
    if (g.decretIds.length < 50) g.decretIds.push(m.decretId);
    if (m.contracteMenor) {
      g.contractesMenors++;
      g.eurosMenors += euros;
      g.menors.push({ data: dia, euros });
    }
  }
  return Array.from(map.values())
    .map(({ menors, ...g }) => ({ ...g, euros: arrod(g.euros), eurosMenors: arrod(g.eurosMenors), riscFraccionament: riscFraccionament(menors) }))
    .sort((a, b) => b.n - a.n || b.euros - a.euros);
}

export function agregarBeneficiaris(rows: FilaDecret[]): BeneficiariAgregat[] {
  return agregarMencions(mencionsBeneficiaris(rows));
}

// ─── Agrupacions genèriques ───────────────────────────────────────────────────

export type AgruparPer = "mes" | "trimestre" | "any" | "categoria" | "beneficiari";

/** Comptes i imports d'un conjunt de decrets agrupats per període, categoria o beneficiari. */
export function agruparDecrets(rows: FilaDecret[], per: AgruparPer): GrupCompte[] {
  if (per === "beneficiari") {
    return agregarBeneficiaris(rows).map((b) => ({ clau: b.clau, label: b.nom, n: b.n, euros: b.euros }));
  }
  const map = new Map<string, GrupCompte>();
  for (const r of rows) {
    let clau: string;
    let label: string;
    let color: string | undefined;
    if (per === "categoria") {
      const c = categoriaInfo(r.categoria ?? r.ia?.categoria ?? null);
      clau = r.categoria ?? r.ia?.categoria ?? "SENSE";
      label = r.categoria || r.ia ? c.label : "Sense analitzar";
      color = c.color;
    } else if (per === "mes") {
      clau = mesDe(r.data);
      label = labelMes(clau);
    } else if (per === "trimestre") {
      clau = trimestreDe(r.data);
      label = clau.replace("-", " ");
    } else {
      clau = isoDia(r.data).slice(0, 4);
      label = clau;
    }
    const g = map.get(clau) ?? { clau, label, n: 0, euros: 0, ...(color && { color }) };
    g.n++;
    g.euros = arrod(g.euros + (r.importTotal ?? r.ia?.importTotal ?? 0));
    map.set(clau, g);
  }
  const out = Array.from(map.values());
  return per === "categoria" ? out.sort((a, b) => b.n - a.n) : out.sort((a, b) => a.clau.localeCompare(b.clau));
}

/** Sèrie mensual contínua (inclou els mesos sense decrets), com a màxim els últims `max` mesos. */
export function serieMensual(rows: FilaDecret[], max = 36): { mes: string; n: number; euros: number }[] {
  return serieMensualDeComptes(
    agruparDecrets(rows, "mes").map((g) => ({ mes: g.clau, n: g.n, euros: g.euros })),
    max
  );
}

/** Sèrie mensual contínua a partir dels comptes per mes (YYYY-MM) ja agregats. */
export function serieMensualDeComptes(comptes: { mes: string; n: number; euros: number }[], max = 36): { mes: string; n: number; euros: number }[] {
  const valids = comptes.filter((c) => /^\d{4}-\d{2}$/.test(c.mes));
  if (!valids.length) return [];
  const g = new Map(valids.map((x) => [x.mes, x]));
  const idx = valids.map((c) => idxMes(c.mes));
  const fi = idx.reduce((m, x) => (x > m ? x : m), -Infinity);
  const min = idx.reduce((m, x) => (x < m ? x : m), Infinity);
  const inici = Math.max(min, fi - max + 1);
  const out: { mes: string; n: number; euros: number }[] = [];
  for (let i = inici; i <= fi; i++) {
    const mes = mesDeIdx(i);
    const x = g.get(mes);
    out.push({ mes, n: x?.n ?? 0, euros: arrod(x?.euros ?? 0) });
  }
  return out;
}

// ─── Tendències ───────────────────────────────────────────────────────────────

export interface ItemTendencia {
  dimensio: Tendencia["dimensio"];
  clau: string;
  label: string;
}

/** Elements (categoria, temes, tipus de fet) que aporta un decret a les tendències. */
export function itemsTendencia(r: FilaDecret): ItemTendencia[] {
  const out: ItemTendencia[] = [];
  const cat = r.categoria ?? r.ia?.categoria;
  if (cat) out.push({ dimensio: "categoria", clau: cat, label: categoriaInfo(cat).label });
  const temes = r.ia?.temes?.length ? r.ia.temes : r.temesPrincipals;
  const vistos = new Set<string>();
  for (const t of temes ?? []) {
    const k = normalitzaText(t);
    if (!k || vistos.has(k)) continue;
    vistos.add(k);
    out.push({ dimensio: "tema", clau: k, label: t });
  }
  const fets = new Set<string>();
  for (const f of r.ia?.fets ?? []) {
    const k = normalitzaText(f.tipus);
    if (!k || fets.has(k)) continue;
    fets.add(k);
    out.push({ dimensio: "fet", clau: k, label: f.tipus });
  }
  return out;
}

/**
 * Creixement de cada categoria/tema/tipus de fet: decrets dels últims `mesos`
 * mesos (fins al mes del decret més recent, o `ref`) vs. els `mesos` anteriors.
 * Només es tenen en compte els elements amb almenys `minim` decrets entre totes dues finestres.
 */
export function calcularTendencies(
  rows: FilaDecret[],
  opts: { mesos?: number; ref?: Date | string; minim?: number; items?: (r: FilaDecret) => ItemTendencia[] } = {}
): { tendencies: Tendencia[]; finestres: EstadistiquesDecrets["finestres"] } {
  const mesos = opts.mesos ?? 3;
  const minim = opts.minim ?? 3;
  const items = opts.items ?? itemsTendencia;
  if (!rows.length) return { tendencies: [], finestres: null };
  const refIdx = opts.ref ? idxMes(mesDe(opts.ref)) : rows.reduce((m, r) => Math.max(m, idxMes(mesDe(r.data))), -Infinity);
  const iniciRecent = refIdx - mesos + 1;
  const iniciAnterior = iniciRecent - mesos;

  const comptes: CompteTendencia[] = [];
  const map = new Map<string, CompteTendencia>();
  for (const r of rows) {
    const i = idxMes(mesDe(r.data));
    if (i < iniciAnterior || i > refIdx) continue;
    const recent = i >= iniciRecent;
    for (const it of items(r)) {
      const k = `${it.dimensio}:${it.clau}`;
      let t = map.get(k);
      if (!t) {
        t = { ...it, recent: 0, anterior: 0 };
        map.set(k, t);
        comptes.push(t);
      }
      if (recent) t.recent++;
      else t.anterior++;
    }
  }
  return { tendencies: tendenciesDeComptes(comptes, minim), finestres: finestresTendencia(refIdx, mesos) };
}

export interface CompteTendencia extends ItemTendencia {
  recent: number;
  anterior: number;
}

/** Finestres recent/anterior de `mesos` mesos que acaben al mes `refIdx` (idxMes). */
export function finestresTendencia(refIdx: number, mesos = 3): NonNullable<EstadistiquesDecrets["finestres"]> {
  const iniciRecent = refIdx - mesos + 1;
  const iniciAnterior = iniciRecent - mesos;
  return { recent: [mesDeIdx(iniciRecent), mesDeIdx(refIdx)], anterior: [mesDeIdx(iniciAnterior), mesDeIdx(iniciRecent - 1)] };
}

/**
 * Tendències a partir de comptes per element i finestra. Fusiona els elements
 * amb la mateixa clau (p. ex. variants d'escriptura agrupades per SQL), filtra
 * els que no arriben a `minim` i ordena pel creixement absolut.
 */
export function tendenciesDeComptes(comptes: CompteTendencia[], minim = 3): Tendencia[] {
  const map = new Map<string, CompteTendencia>();
  for (const c of comptes) {
    const k = `${c.dimensio}:${c.clau}`;
    const t = map.get(k);
    if (t) {
      t.recent += c.recent;
      t.anterior += c.anterior;
    } else map.set(k, { ...c });
  }
  return Array.from(map.values())
    .filter((t) => t.recent + t.anterior >= minim)
    .map((t) => ({ ...t, delta: t.recent - t.anterior, creixement: t.anterior ? Math.round(((t.recent - t.anterior) / t.anterior) * 100) / 100 : null }))
    .sort((a, b) => b.delta - a.delta || (b.creixement ?? 99) - (a.creixement ?? 99) || b.recent - a.recent);
}

// ─── Fets ─────────────────────────────────────────────────────────────────────

export function agregarFets(rows: FilaDecret[], maxTipus = 12): FetsPerTipus[] {
  const comptes: { tipus: string; mes: string; n: number }[] = [];
  for (const r of rows) for (const f of r.ia?.fets ?? []) comptes.push({ tipus: f.tipus, mes: mesDe(f.data ?? r.data), n: 1 });
  return fetsDeComptes(comptes, maxTipus);
}

/** Fets per tipus (fusionant variants d'escriptura) a partir de comptes per tipus i mes. */
export function fetsDeComptes(comptes: { tipus: string; mes: string; n: number }[], maxTipus = 12): FetsPerTipus[] {
  const map = new Map<string, { tipus: string; n: number; mesos: Map<string, number> }>();
  for (const c of comptes) {
    const k = normalitzaText(c.tipus);
    if (!k) continue;
    const g = map.get(k) ?? { tipus: c.tipus, n: 0, mesos: new Map<string, number>() };
    g.n += c.n;
    g.mesos.set(c.mes, (g.mesos.get(c.mes) ?? 0) + c.n);
    map.set(k, g);
  }
  return Array.from(map.values())
    .sort((a, b) => b.n - a.n)
    .slice(0, maxTipus)
    .map((g) => ({
      tipus: g.tipus,
      n: g.n,
      perMes: Array.from(g.mesos.entries()).map(([mes, n]) => ({ mes, n })).sort((a, b) => a.mes.localeCompare(b.mes)),
    }));
}

// ─── Tauler ───────────────────────────────────────────────────────────────────

export function calcularEstadistiques(rows: FilaDecret[]): EstadistiquesDecrets {
  const analitzats = rows.filter((r) => r.ia);
  const dates = rows.map((r) => isoDia(r.data)).sort();

  const alertes: AlertaLlista[] = [];
  const perTipusAlerta = new Map<string, number>();
  for (const r of rows) {
    for (const a of r.ia?.alertes ?? []) {
      alertes.push({
        decretId: r.id, titol: r.titol, numero: r.numero, data: isoDia(r.data),
        tipus: a.tipus, label: TIPUS_ALERTA_LABEL[a.tipus as TipusAlerta] ?? a.tipus, descripcio: a.descripcio, gravetat: a.gravetat,
      });
      perTipusAlerta.set(a.tipus, (perTipusAlerta.get(a.tipus) ?? 0) + 1);
    }
  }
  alertes.sort((a, b) => b.gravetat - a.gravetat || b.data.localeCompare(a.data));

  const rellevants = analitzats
    .filter((r) => (r.rellevancia ?? r.ia?.rellevancia ?? 0) >= 3)
    .sort((a, b) => (b.rellevancia ?? 0) - (a.rellevancia ?? 0) || b.numAlertes - a.numAlertes || isoDia(b.data).localeCompare(isoDia(a.data)))
    .slice(0, 10)
    .map((r) => ({
      id: r.id, titol: r.titol, numero: r.numero, data: isoDia(r.data), categoria: r.categoria,
      rellevancia: r.rellevancia ?? r.ia?.rellevancia ?? 0, importTotal: r.importTotal, numAlertes: r.numAlertes,
      motiu: r.ia?.motiuRellevancia ?? null,
    }));

  const { tendencies, finestres } = calcularTendencies(analitzats);

  return {
    total: rows.length,
    analitzats: analitzats.length,
    importTotal: arrod(rows.reduce((s, r) => s + (r.importTotal ?? 0), 0)),
    numAlertes: alertes.length,
    decretsAmbAlertes: rows.filter((r) => r.numAlertes > 0).length,
    contractesMenors: analitzats.filter((r) => r.ia?.contracteMenor).length,
    periode: { desde: dates[0] ?? null, fins: dates[dates.length - 1] ?? null },
    perCategoria: agruparDecrets(analitzats, "categoria"),
    perMes: serieMensual(rows),
    topBeneficiaris: agregarBeneficiaris(analitzats).slice(0, 15),
    alertes: alertes.slice(0, 40),
    alertesPerTipus: Array.from(perTipusAlerta.entries())
      .map(([clau, n]) => ({ clau, label: TIPUS_ALERTA_LABEL[clau as TipusAlerta] ?? clau, n, euros: 0 }))
      .sort((a, b) => b.n - a.n),
    rellevants,
    fetsPerTipus: agregarFets(analitzats),
    tendencies: tendencies.slice(0, 15),
    finestres,
  };
}

// ─── Mateix beneficiari (fitxa del decret) ────────────────────────────────────

const ACCENTS_DE = "ÀÁÂÄÈÉÊËÌÍÎÏÒÓÔÖÙÚÛÜÇÑàáâäèéêëìíîïòóôöùúûüçñ";
const ACCENTS_A = "AAAAEEEEIIIIOOOOUUUUCNaaaaeeeeiiiioooouuuucn";
const SUFIX_JURIDIC = /(slu|sl|sau|sa|sccl|slp|scp|coop)$/;

/**
 * Clau compacta del nom d'un beneficiari: minúscules, sense accents ni signes
 * i sense la forma jurídica final. És exactament el que calcula
 * SQL_CLAU_NOM_BENEFICIARI a Postgres, per comparar-los a la BD.
 */
export function clauNomBeneficiari(nom: string): string {
  let s = "";
  for (const ch of nom) {
    const i = ACCENTS_DE.indexOf(ch);
    s += i >= 0 ? ACCENTS_A[i] : ch;
  }
  return s.toLowerCase().replace(/[^a-z0-9]/g, "").replace(SUFIX_JURIDIC, "");
}

/** Expressió SQL equivalent a clauNomBeneficiari sobre `expr` (text). */
export function sqlClauNomBeneficiari(expr: string): string {
  return `regexp_replace(regexp_replace(lower(translate(${expr}, '${ACCENTS_DE}', '${ACCENTS_A}')), '[^a-z0-9]', '', 'g'), '${SUFIX_JURIDIC.source}', '')`;
}
