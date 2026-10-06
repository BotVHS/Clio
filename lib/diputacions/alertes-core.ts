/**
 * Detectors deterministes d'alertes («red flags») sobre dades públiques
 * d'institucions. Funcions PURES (sense BD ni IA) — testejades a
 * __tests__/institucions-alertes.test.ts.
 *
 * IMPORTANT: són indicis per revisar, no acusacions. Cada alerta explica
 * exactament quina regla s'ha complert i amb quines dades; la IA només en
 * redacta el context (lib/diputacions/ia-analisi.ts).
 */

import { createHash } from "crypto";

export type Severitat = "ALTA" | "MITJANA" | "BAIXA";

export type ReglaAlerta =
  | "FRAGMENTACIO"
  | "MENOR_LLINDAR"
  | "ADJUDICATARI_RECURRENT"
  | "LICITADOR_UNIC"
  | "SENSE_PUBLICITAT"
  | "MODIFICACIO"
  | "INCREMENT_RETRIBUCIO"
  | "CONCENTRACIO_SUBVENCIONS"
  | "DESPESA_TEMATICA"
  | "DESVIACIO_PRESSUPOST"
  | "ACTA_IA";

export const REGLES: Record<ReglaAlerta, { label: string; descripcio: string }> = {
  FRAGMENTACIO: { label: "Possible fraccionament", descripcio: "Diversos contractes menors al mateix proveïdor i del mateix tipus el mateix any que, sumats, superen el llindar del contracte menor." },
  MENOR_LLINDAR: { label: "Menors arran del llindar", descripcio: "Contractes menors adjudicats per imports entre el 90% i el 100% del llindar legal." },
  ADJUDICATARI_RECURRENT: { label: "Adjudicatari recurrent", descripcio: "Proveïdor que acumula molts contractes o una part important de l'import adjudicat durant diversos anys." },
  LICITADOR_UNIC: { label: "Una sola oferta", descripcio: "Contractes d'import elevat adjudicats amb una única oferta rebuda." },
  SENSE_PUBLICITAT: { label: "Sense publicitat / emergència", descripcio: "Adjudicacions per procediment negociat sense publicitat o d'emergència d'import rellevant." },
  MODIFICACIO: { label: "Modificació de contracte", descripcio: "Modificacions o pròrrogues de contractes d'import rellevant registrades al RPC." },
  INCREMENT_RETRIBUCIO: { label: "Increment de retribució", descripcio: "Càrrec la retribució anual del qual ha augmentat respecte de l'any anterior per sobre del llindar." },
  CONCENTRACIO_SUBVENCIONS: { label: "Concentració de subvencions", descripcio: "Beneficiari privat que rep una part desproporcionada de les subvencions de l'any." },
  DESPESA_TEMATICA: { label: "Despesa temàtica", descripcio: "Despesa en subvencions, contractes i convenis classificada en categories temàtiques configurables." },
  DESVIACIO_PRESSUPOST: { label: "Desviació pressupostària", descripcio: "Diferència rellevant entre el pressupost aprovat i el liquidat, o creixement fort d'un capítol." },
  ACTA_IA: { label: "Detectat a les actes (IA)", descripcio: "Punt d'una acta que la IA ha marcat per revisar." },
};

export interface AlertaCandidata {
  regla: ReglaAlerta;
  severitat: Severitat;
  titol: string;
  descripcio: string;
  import: number | null;
  data: Date | null;
  entitat: string | null;
  refs: Array<{ tipus: string; id: string }>;
  dades: Record<string, unknown>;
  clau: string;
}

export function clauAlerta(diputacioId: string, regla: string, ...parts: Array<string | number | null | undefined>): string {
  return createHash("sha1").update([diputacioId, regla, ...parts.map((p) => String(p ?? ""))].join("|")).digest("hex");
}

const euro = (n: number) => n.toLocaleString("ca-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

/** Normalitza noms d'empresa per agrupar variants («ACME, S.L.» = «Acme SL»). */
export function normalitzaEntitat(nom: string): string {
  return nom
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[.,;:'"`´()\-_/\\]/g, " ")
    .replace(/\bUNIPERSONAL\b/g, " ")
    .replace(/\b(S\s?L\s?U|S\s?L\s?L|S\s?L|S\s?A\s?U|S\s?A|S\s?C\s?C\s?L|S\s?C\s?P|S\s?COOP|SCCL|SLU|SLP|SAU)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const RE_ENTITAT_PUBLICA = /\b(ajuntament|consell comarcal|mancomunitat|consorci|entitat municipal|diputaci[oó]|generalitat|universitat|area metropolitana|àrea metropolitana|organisme aut[oò]nom|patronat|institut municipal)\b/i;
/** Sufixos de tipus d'ens del RAISC: «AJ. DE BANYOLES (AJ)», «(CC)», «(EMD)»… */
const RE_SUFIX_ENS = /(^|\s)AJ\.\s|\((AJ|CC|EMD|CO|MA|CS|DP|OA|EM|EPE|SM)\)\s*$/i;
export function esEntitatPublica(nom: string): boolean {
  return RE_ENTITAT_PUBLICA.test(nom) || RE_SUFIX_ENS.test(nom);
}

/** Subministraments regulats (aigua, electricitat, gas, carburants): fraccionament no significatiu. */
export function esSubministramentRegulat(cpv: string | null | undefined): boolean {
  return !!cpv && /^(651|653|09)/.test(cpv.replace(/\D/g, ""));
}

// ─── Contractació ────────────────────────────────────────────────────────────

export interface ContracteDetector {
  id: string;
  font: string;
  estat: string | null;
  objecte: string;
  adjudicatari: string | null;
  nifAdjudicatari: string | null;
  importAdjudicacio: number | null;
  importSenseIva: number | null;
  ofertesRebudes: number | null;
  procediment: string | null;
  tipusContracte: string | null;
  codiCpv: string | null;
  dataAdjudicacio: Date | null;
}

export interface Llindars {
  menor: number;
  menorObres: number;
}

export const LLINDARS_DEFECTE: Llindars = { menor: 15000, menorObres: 40000 };

export function esMenor(c: Pick<ContracteDetector, "procediment" | "estat">): boolean {
  return /menor/i.test(c.procediment ?? "") || c.estat === "menor";
}

export function esAdjudicacio(c: Pick<ContracteDetector, "font" | "estat">): boolean {
  if (c.font === "RPC") return c.estat === "menor";
  return ["Adjudicació", "Formalització", "Execució"].includes(c.estat ?? "");
}

function llindarDe(c: Pick<ContracteDetector, "tipusContracte">, l: Llindars): number {
  return /obr/i.test(c.tipusContracte ?? "") ? l.menorObres : l.menor;
}

const impSense = (c: ContracteDetector) => c.importSenseIva ?? (c.importAdjudicacio !== null ? c.importAdjudicacio / 1.21 : 0);

function claveEmpresa(c: ContracteDetector): string | null {
  if (c.nifAdjudicatari) return c.nifAdjudicatari.toUpperCase();
  return c.adjudicatari ? normalitzaEntitat(c.adjudicatari) : null;
}

/** Fraccionament: ≥3 menors, mateix proveïdor + tipus + any, suma > llindar. */
export function detectaFragmentacio(diputacioId: string, contractes: ContracteDetector[], l: Llindars = LLINDARS_DEFECTE): AlertaCandidata[] {
  const grups = new Map<string, ContracteDetector[]>();
  for (const c of contractes) {
    if (!esMenor(c) || !esAdjudicacio(c) || !c.dataAdjudicacio || esSubministramentRegulat(c.codiCpv)) continue;
    const emp = claveEmpresa(c);
    if (!emp) continue;
    const k = `${emp}|${(c.tipusContracte ?? "").toLowerCase()}|${c.dataAdjudicacio.getUTCFullYear()}`;
    grups.set(k, [...(grups.get(k) ?? []), c]);
  }
  const out: AlertaCandidata[] = [];
  for (const [k, cs] of Array.from(grups.entries())) {
    if (cs.length < 3) continue;
    const llindar = llindarDe(cs[0], l);
    const total = cs.reduce((a, c) => a + impSense(c), 0);
    if (total <= llindar) continue;
    const any = cs[0].dataAdjudicacio!.getUTCFullYear();
    const severitat: Severitat = total > 3 * llindar && cs.length >= 5 ? "ALTA" : total > 1.5 * llindar ? "MITJANA" : "BAIXA";
    const nom = cs[0].adjudicatari ?? k.split("|")[0];
    const ordenats = [...cs].sort((a, b) => impSense(b) - impSense(a));
    out.push({
      regla: "FRAGMENTACIO",
      severitat,
      titol: `${cs.length} contractes menors a ${nom} (${any}) sumen ${euro(total)}`,
      descripcio:
        `El ${any} s'han adjudicat ${cs.length} contractes menors de ${cs[0].tipusContracte?.toLowerCase() || "mateix tipus"} a ${nom}, ` +
        `que sumen ${euro(total)} sense IVA, per sobre del llindar del contracte menor (${euro(llindar)}). ` +
        `Cal comprovar si responen a una mateixa necessitat que s'hauria d'haver licitat conjuntament.`,
      import: Math.round(total),
      data: ordenats.map((c) => c.dataAdjudicacio!).sort((a, b) => b.getTime() - a.getTime())[0],
      entitat: nom,
      refs: ordenats.slice(0, 50).map((c) => ({ tipus: "licitacio", id: c.id })),
      dades: { any, n: cs.length, total: Math.round(total), llindar, objectes: ordenats.slice(0, 8).map((c) => `${c.objecte.slice(0, 120)} (${euro(impSense(c))})`) },
      clau: clauAlerta(diputacioId, "FRAGMENTACIO", k),
    });
  }
  return out;
}

/** Menors entre el 90% i el 100% del llindar: agrupats per proveïdor i any (≥2). */
export function detectaMenorsLlindar(diputacioId: string, contractes: ContracteDetector[], l: Llindars = LLINDARS_DEFECTE): AlertaCandidata[] {
  const grups = new Map<string, ContracteDetector[]>();
  for (const c of contractes) {
    if (!esMenor(c) || !esAdjudicacio(c) || !c.dataAdjudicacio) continue;
    const llindar = llindarDe(c, l);
    const imp = impSense(c);
    if (imp < 0.9 * llindar || imp > llindar) continue;
    const emp = claveEmpresa(c) ?? "?";
    const k = `${emp}|${c.dataAdjudicacio.getUTCFullYear()}`;
    grups.set(k, [...(grups.get(k) ?? []), c]);
  }
  const out: AlertaCandidata[] = [];
  for (const [k, cs] of Array.from(grups.entries())) {
    if (cs.length < 2) continue;
    const total = cs.reduce((a, c) => a + impSense(c), 0);
    const any = cs[0].dataAdjudicacio!.getUTCFullYear();
    const nom = cs[0].adjudicatari ?? "proveïdor sense identificar";
    out.push({
      regla: "MENOR_LLINDAR",
      severitat: cs.length >= 4 ? "MITJANA" : "BAIXA",
      titol: `${cs.length} menors arran del llindar a ${nom} (${any})`,
      descripcio: `${nom} ha rebut ${cs.length} contractes menors el ${any} amb imports entre el 90% i el 100% del llindar legal (total ${euro(total)}).`,
      import: Math.round(total),
      data: cs[0].dataAdjudicacio,
      entitat: nom,
      refs: cs.slice(0, 50).map((c) => ({ tipus: "licitacio", id: c.id })),
      dades: { any, n: cs.length, total: Math.round(total) },
      clau: clauAlerta(diputacioId, "MENOR_LLINDAR", k),
    });
  }
  return out;
}

/** Proveïdor amb ≥8% de l'import adjudicat (≥5 contractes) o ≥30 contractes en 3 anys. */
export function detectaAdjudicatarisRecurrents(diputacioId: string, contractes: ContracteDetector[], ara = new Date()): AlertaCandidata[] {
  const desDe = new Date(Date.UTC(ara.getUTCFullYear() - 3, 0, 1));
  const recents = contractes.filter((c) => esAdjudicacio(c) && c.dataAdjudicacio && c.dataAdjudicacio >= desDe);
  const total = recents.reduce((a, c) => a + (c.importAdjudicacio ?? 0), 0);
  if (!recents.length || total <= 0) return [];
  const grups = new Map<string, ContracteDetector[]>();
  for (const c of recents) {
    const emp = claveEmpresa(c);
    if (!emp || esEntitatPublica(c.adjudicatari ?? "")) continue;
    grups.set(emp, [...(grups.get(emp) ?? []), c]);
  }
  const out: AlertaCandidata[] = [];
  for (const [emp, cs] of Array.from(grups.entries())) {
    const suma = cs.reduce((a, c) => a + (c.importAdjudicacio ?? 0), 0);
    const quota = suma / total;
    const anys = new Set(cs.map((c) => c.dataAdjudicacio!.getUTCFullYear()));
    if (!((quota >= 0.08 && cs.length >= 5) || cs.length >= 30)) continue;
    const nom = cs[0].adjudicatari ?? emp;
    out.push({
      regla: "ADJUDICATARI_RECURRENT",
      severitat: quota >= 0.15 ? "ALTA" : quota >= 0.08 || cs.length >= 60 ? "MITJANA" : "BAIXA",
      titol: `${nom}: ${cs.length} contractes i ${(quota * 100).toFixed(1)}% de l'import adjudicat`,
      descripcio:
        `Des del ${desDe.getUTCFullYear()}, ${nom} ha rebut ${cs.length} contractes per ${euro(suma)} ` +
        `(${(quota * 100).toFixed(1)}% de tot l'import adjudicat) en ${anys.size} anys diferents.`,
      import: Math.round(suma),
      data: cs.map((c) => c.dataAdjudicacio!).sort((a, b) => b.getTime() - a.getTime())[0],
      entitat: nom,
      refs: cs.sort((a, b) => (b.importAdjudicacio ?? 0) - (a.importAdjudicacio ?? 0)).slice(0, 50).map((c) => ({ tipus: "licitacio", id: c.id })),
      dades: { n: cs.length, suma: Math.round(suma), quota: Math.round(quota * 1000) / 10, anys: Array.from(anys).sort() },
      clau: clauAlerta(diputacioId, "ADJUDICATARI_RECURRENT", emp),
    });
  }
  return out;
}

/** Una sola oferta en contractes ≥ 100.000 €. */
export function detectaLicitadorUnic(diputacioId: string, contractes: ContracteDetector[]): AlertaCandidata[] {
  return contractes
    .filter((c) => c.ofertesRebudes === 1 && (c.importAdjudicacio ?? 0) >= 100_000 && esAdjudicacio(c))
    .map((c) => ({
      regla: "LICITADOR_UNIC" as const,
      severitat: ((c.importAdjudicacio ?? 0) >= 500_000 ? "ALTA" : "MITJANA") as Severitat,
      titol: `Una sola oferta: ${c.objecte.slice(0, 110)}`,
      descripcio: `Adjudicat a ${c.adjudicatari ?? "—"} per ${euro(c.importAdjudicacio ?? 0)} amb una única oferta rebuda (procediment: ${c.procediment ?? "—"}).`,
      import: c.importAdjudicacio,
      data: c.dataAdjudicacio,
      entitat: c.adjudicatari,
      refs: [{ tipus: "licitacio", id: c.id }],
      dades: { procediment: c.procediment, ofertes: 1 },
      clau: clauAlerta(diputacioId, "LICITADOR_UNIC", c.id),
    }));
}

/** Negociat sense publicitat o emergència ≥ 50.000 €. */
export function detectaSensePublicitat(diputacioId: string, contractes: ContracteDetector[]): AlertaCandidata[] {
  return contractes
    .filter((c) => /sense publicitat|emerg[eè]nc/i.test(c.procediment ?? "") && (c.importAdjudicacio ?? 0) >= 50_000 && esAdjudicacio(c))
    .map((c) => ({
      regla: "SENSE_PUBLICITAT" as const,
      severitat: ((c.importAdjudicacio ?? 0) >= 300_000 ? "ALTA" : "MITJANA") as Severitat,
      titol: `${c.procediment}: ${c.objecte.slice(0, 110)}`,
      descripcio: `Adjudicat a ${c.adjudicatari ?? "—"} per ${euro(c.importAdjudicacio ?? 0)} mitjançant «${c.procediment}», sense concurrència pública ordinària.`,
      import: c.importAdjudicacio,
      data: c.dataAdjudicacio,
      entitat: c.adjudicatari,
      refs: [{ tipus: "licitacio", id: c.id }],
      dades: { procediment: c.procediment },
      clau: clauAlerta(diputacioId, "SENSE_PUBLICITAT", c.id),
    }));
}

/** Modificacions (RPC) ≥ 50.000 € (les pròrrogues són habituals i no s'assenyalen). */
export function detectaModificacions(diputacioId: string, contractes: ContracteDetector[]): AlertaCandidata[] {
  return contractes
    .filter((c) => c.font === "RPC" && c.estat === "modificació" && (c.importAdjudicacio ?? 0) >= 50_000)
    .map((c) => ({
      regla: "MODIFICACIO" as const,
      severitat: ((c.importAdjudicacio ?? 0) >= 250_000 ? "MITJANA" : "BAIXA") as Severitat,
      titol: `${c.estat === "modificació" ? "Modificació" : "Pròrroga"} de ${euro(c.importAdjudicacio ?? 0)}: ${c.objecte.slice(0, 100)}`,
      descripcio: `${c.estat === "modificació" ? "Modificació" : "Pròrroga"} registrada al RPC del contracte amb ${c.adjudicatari ?? "—"} per ${euro(c.importAdjudicacio ?? 0)}.`,
      import: c.importAdjudicacio,
      data: c.dataAdjudicacio,
      entitat: c.adjudicatari,
      refs: [{ tipus: "licitacio", id: c.id }],
      dades: { estat: c.estat },
      clau: clauAlerta(diputacioId, "MODIFICACIO", c.id),
    }));
}

// ─── Retribucions ────────────────────────────────────────────────────────────

export interface RetribucioDetector {
  id: string;
  any: number;
  nom: string;
  carrec: string | null;
  importAnualBrut: number | null;
}

/** Increment interanual ≥ 5% (MITJANA) / ≥ 15% (ALTA) per persona. */
export function detectaIncrementsRetribucio(diputacioId: string, rows: RetribucioDetector[]): AlertaCandidata[] {
  const perPersona = new Map<string, RetribucioDetector[]>();
  for (const r of rows) {
    if (!r.importAnualBrut) continue;
    const k = normalitzaEntitat(r.nom);
    perPersona.set(k, [...(perPersona.get(k) ?? []), r]);
  }
  const out: AlertaCandidata[] = [];
  for (const [k, rs] of Array.from(perPersona.entries())) {
    const ord = rs.sort((a, b) => a.any - b.any);
    for (let i = 1; i < ord.length; i++) {
      const a = ord[i - 1], b = ord[i];
      if (b.any !== a.any + 1 || !a.importAnualBrut || !b.importAnualBrut) continue;
      const pct = (b.importAnualBrut - a.importAnualBrut) / a.importAnualBrut;
      if (pct < 0.05) continue;
      out.push({
        regla: "INCREMENT_RETRIBUCIO",
        severitat: pct >= 0.15 ? "ALTA" : "MITJANA",
        titol: `${b.nom}: +${(pct * 100).toFixed(1)}% de retribució (${a.any}→${b.any})`,
        descripcio: `La retribució anual bruta de ${b.nom}${b.carrec ? ` (${b.carrec})` : ""} passa de ${euro(a.importAnualBrut)} (${a.any}) a ${euro(b.importAnualBrut)} (${b.any}).`,
        import: Math.round(b.importAnualBrut - a.importAnualBrut),
        data: new Date(Date.UTC(b.any, 0, 1)),
        entitat: b.nom,
        refs: [{ tipus: "retribucio", id: b.id }, { tipus: "retribucio", id: a.id }],
        dades: { anterior: a.importAnualBrut, actual: b.importAnualBrut, pct: Math.round(pct * 1000) / 10 },
        clau: clauAlerta(diputacioId, "INCREMENT_RETRIBUCIO", k, b.any),
      });
    }
  }
  return out;
}

// ─── Subvencions ─────────────────────────────────────────────────────────────

export interface SubvencioDetector {
  id: string;
  beneficiari: string | null;
  nifBeneficiari: string | null;
  import: number | null;
  any: number | null;
  convocatoria: string | null;
  objecte: string | null;
  dataConcessio: Date | null;
}

/** Beneficiari privat amb ≥3% de l'import de l'any (i ≥ 50.000 €). */
export function detectaConcentracioSubvencions(diputacioId: string, subv: SubvencioDetector[]): AlertaCandidata[] {
  const perAny = new Map<number, SubvencioDetector[]>();
  for (const s of subv) if (s.any && s.import) perAny.set(s.any, [...(perAny.get(s.any) ?? []), s]);
  const out: AlertaCandidata[] = [];
  for (const [any, ss] of Array.from(perAny.entries())) {
    const total = ss.reduce((a, s) => a + (s.import ?? 0), 0);
    const grups = new Map<string, SubvencioDetector[]>();
    for (const s of ss) {
      if (!s.beneficiari || esEntitatPublica(s.beneficiari)) continue;
      const k = s.nifBeneficiari ?? normalitzaEntitat(s.beneficiari);
      grups.set(k, [...(grups.get(k) ?? []), s]);
    }
    for (const [k, g] of Array.from(grups.entries())) {
      const suma = g.reduce((a, s) => a + (s.import ?? 0), 0);
      const quota = suma / total;
      if (quota < 0.03 || suma < 50_000) continue;
      const nom = g[0].beneficiari!;
      out.push({
        regla: "CONCENTRACIO_SUBVENCIONS",
        severitat: quota >= 0.1 ? "ALTA" : "MITJANA",
        titol: `${nom}: ${euro(suma)} en subvencions el ${any} (${(quota * 100).toFixed(1)}%)`,
        descripcio: `${nom} ha rebut ${g.length} concessions per ${euro(suma)} el ${any}, el ${(quota * 100).toFixed(1)}% de totes les subvencions de l'any (${euro(total)}).`,
        import: Math.round(suma),
        data: g.map((s) => s.dataConcessio).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? null,
        entitat: nom,
        refs: g.slice(0, 50).map((s) => ({ tipus: "subvencio", id: s.id })),
        dades: { any, n: g.length, suma: Math.round(suma), quota: Math.round(quota * 1000) / 10, convocatories: Array.from(new Set(g.map((s) => s.convocatoria).filter(Boolean))).slice(0, 5) },
        clau: clauAlerta(diputacioId, "CONCENTRACIO_SUBVENCIONS", k, any),
      });
    }
  }
  return out;
}

// ─── Despesa temàtica ────────────────────────────────────────────────────────

export interface CategoriaTematica {
  id: string;
  label: string;
  paraules: string[];
}

/** Categories per defecte (editables a la Configuració). Etiquetes descriptives i neutres. */
export const CATEGORIES_TEMATIQUES_DEFECTE: CategoriaTematica[] = [
  { id: "politica-linguistica", label: "Política lingüística", paraules: ["normalització lingüística", "política lingüística", "foment de la llengua", "Plataforma per la Llengua", "voluntariat per la llengua"] },
  { id: "memoria-democratica", label: "Memòria històrica i democràtica", paraules: ["memòria històrica", "memòria democràtica", "fosses", "exili republicà"] },
  { id: "cooperacio-internacional", label: "Cooperació internacional", paraules: ["cooperació internacional", "cooperació al desenvolupament", "solidaritat internacional", "Fons Català de Cooperació", "ajuda humanitària"] },
  { id: "igualtat-lgtbi", label: "Igualtat, gènere i LGTBI", paraules: ["igualtat de gènere", "perspectiva de gènere", "LGTBI", "feminisme", "feminista", "violència masclista", "coeducació", "diversitat sexual"] },
  { id: "entitats-politiques", label: "Entitats polítiques i municipalistes", paraules: ["Associació de Municipis per la Independència", "AMI", "Òmnium", "Assemblea Nacional Catalana", "Associació Catalana de Municipis", "Federació de Municipis"] },
  { id: "comunicacio-institucional", label: "Comunicació i publicitat institucional", paraules: ["publicitat institucional", "campanya de comunicació", "inserció publicitària", "patrocini", "mitjans de comunicació"] },
  { id: "immigracio-acollida", label: "Immigració i acollida", paraules: ["acollida", "immigració", "interculturalitat", "persones migrades", "refugiats"] },
  { id: "protocol", label: "Protocol i actes institucionals", paraules: ["protocol", "recepció institucional", "càtering", "àpat", "obsequis institucionals"] },
];

const sensAccents = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Compila les paraules d'una categoria: sigles curtes (≤4) sensibles a majúscules. */
export function compilaCategoria(c: CategoriaTematica): (text: string) => boolean {
  const curtes = c.paraules.filter((p) => p.length <= 4 && p === p.toUpperCase());
  const llargues = c.paraules.filter((p) => !curtes.includes(p)).map((p) => sensAccents(p.toLowerCase()));
  const reCurtes = curtes.length ? new RegExp(`(^|[^\\p{L}])(${curtes.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})([^\\p{L}]|$)`, "u") : null;
  return (text: string) => {
    if (reCurtes && reCurtes.test(text)) return true;
    const t = sensAccents(text.toLowerCase());
    return llargues.some((p) => t.includes(p));
  };
}

export interface ElementDespesa {
  tipus: "licitacio" | "subvencio" | "conveni";
  id: string;
  text: string;
  import: number | null;
  any: number | null;
  entitat: string | null;
  data: Date | null;
}

/** Una alerta (informativa) per categoria i any amb tots els elements que hi encaixen. */
export function detectaDespesaTematica(diputacioId: string, elements: ElementDespesa[], categories: CategoriaTematica[], ara = new Date()): AlertaCandidata[] {
  const out: AlertaCandidata[] = [];
  const anyMin = ara.getUTCFullYear() - 8;
  for (const cat of categories) {
    const encaixa = compilaCategoria(cat);
    const perAny = new Map<number, ElementDespesa[]>();
    for (const e of elements) {
      if (!e.any || e.any < anyMin || !encaixa(e.text)) continue;
      perAny.set(e.any, [...(perAny.get(e.any) ?? []), e]);
    }
    for (const [any, es] of Array.from(perAny.entries())) {
      const total = es.reduce((a, e) => a + (e.import ?? 0), 0);
      if (total < 10_000) continue;
      const ord = [...es].sort((a, b) => (b.import ?? 0) - (a.import ?? 0));
      const perEntitat = new Map<string, number>();
      for (const e of es) if (e.entitat) perEntitat.set(e.entitat, (perEntitat.get(e.entitat) ?? 0) + (e.import ?? 0));
      const top = Array.from(perEntitat.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
      out.push({
        regla: "DESPESA_TEMATICA",
        severitat: total >= 1_000_000 ? "MITJANA" : "BAIXA",
        titol: `${cat.label} (${any}): ${euro(total)} en ${es.length} partides`,
        descripcio:
          `S'han identificat ${es.length} subvencions/contractes/convenis del ${any} relacionats amb «${cat.label}» per ${euro(total)}.` +
          (top.length ? ` Principals destinataris: ${top.map(([n, v]) => `${n} (${euro(v)})`).join(", ")}.` : ""),
        import: Math.round(total),
        data: new Date(Date.UTC(any, 11, 31)),
        entitat: null,
        refs: ord.slice(0, 60).map((e) => ({ tipus: e.tipus, id: e.id })),
        dades: { categoria: cat.id, label: cat.label, any, n: es.length, total: Math.round(total), top: top.map(([n, v]) => ({ nom: n, import: Math.round(v) })) },
        clau: clauAlerta(diputacioId, "DESPESA_TEMATICA", cat.id, any),
      });
    }
  }
  return out;
}

// ─── Pressupost ──────────────────────────────────────────────────────────────

export interface CapitolPressupost {
  anyExercici: number;
  fase: string;
  classificacioCodi: string | null;
  concepte: string | null;
  import: number;
}

/** Capítols de despesa (econòmica, nivell 1): liquidat vs aprovat ±30% (≥2 M€) i creixement interanual ≥20% (≥2 M€). */
export function detectaDesviacionsPressupost(diputacioId: string, totes: CapitolPressupost[], ara = new Date()): AlertaCandidata[] {
  const out: AlertaCandidata[] = [];
  // Només els darrers 6 exercicis (la resta és història poc accionable)
  const caps = totes.filter((c) => c.anyExercici >= ara.getUTCFullYear() - 6);
  const k = (c: CapitolPressupost) => `${c.anyExercici}|${c.classificacioCodi}`;
  const aprovat = new Map(caps.filter((c) => c.fase === "APROVAT").map((c) => [k(c), c]));
  for (const liq of caps.filter((c) => c.fase === "LIQUIDAT")) {
    const ap = aprovat.get(k(liq));
    if (!ap || ap.import <= 0) continue;
    const dif = liq.import - ap.import;
    const pct = dif / ap.import;
    if (Math.abs(pct) < 0.3 || Math.abs(dif) < 2_000_000) continue;
    out.push({
      regla: "DESVIACIO_PRESSUPOST",
      severitat: Math.abs(pct) >= 0.6 ? "MITJANA" : "BAIXA",
      titol: `Cap. ${liq.classificacioCodi} ${liq.concepte ?? ""} (${liq.anyExercici}): liquidat ${pct > 0 ? "+" : ""}${(pct * 100).toFixed(0)}% vs aprovat`,
      descripcio: `El ${liq.anyExercici} el capítol ${liq.classificacioCodi} (${liq.concepte ?? "—"}) es va aprovar amb ${euro(ap.import)} i es van reconèixer obligacions per ${euro(liq.import)}.`,
      import: Math.round(dif),
      data: new Date(Date.UTC(liq.anyExercici, 11, 31)),
      entitat: null,
      refs: [],
      dades: { any: liq.anyExercici, capitol: liq.classificacioCodi, aprovat: ap.import, liquidat: liq.import, pct: Math.round(pct * 1000) / 10 },
      clau: clauAlerta(diputacioId, "DESVIACIO_PRESSUPOST", "liq", k(liq)),
    });
  }
  const aprovats = caps.filter((c) => c.fase === "APROVAT");
  const perCodi = new Map<string, CapitolPressupost[]>();
  for (const c of aprovats) perCodi.set(c.classificacioCodi ?? "", [...(perCodi.get(c.classificacioCodi ?? "") ?? []), c]);
  for (const [codi, cs] of Array.from(perCodi.entries())) {
    const ord = cs.sort((a, b) => a.anyExercici - b.anyExercici);
    for (let i = 1; i < ord.length; i++) {
      const a = ord[i - 1], b = ord[i];
      if (b.anyExercici !== a.anyExercici + 1 || a.import <= 0) continue;
      const pct = (b.import - a.import) / a.import;
      if (pct < 0.2 || b.import - a.import < 2_000_000) continue;
      out.push({
        regla: "DESVIACIO_PRESSUPOST",
        severitat: pct >= 0.4 ? "MITJANA" : "BAIXA",
        titol: `Cap. ${codi} ${b.concepte ?? ""}: +${(pct * 100).toFixed(0)}% (${a.anyExercici}→${b.anyExercici})`,
        descripcio: `El pressupost aprovat del capítol ${codi} (${b.concepte ?? "—"}) passa de ${euro(a.import)} el ${a.anyExercici} a ${euro(b.import)} el ${b.anyExercici}.`,
        import: Math.round(b.import - a.import),
        data: new Date(Date.UTC(b.anyExercici, 0, 1)),
        entitat: null,
        refs: [],
        dades: { capitol: codi, anterior: a.import, actual: b.import, pct: Math.round(pct * 1000) / 10 },
        clau: clauAlerta(diputacioId, "DESVIACIO_PRESSUPOST", "creix", codi, b.anyExercici),
      });
    }
  }
  return out;
}
