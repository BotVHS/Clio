/**
 * Dia D — lògica PURA (sense BD ni xarxa). Testejada a __tests__/diad-*.test.ts.
 *
 * Conté: codis de mesa i INE, DNI/NIE, validació aritmètica de l'acta (A-funcional §5.2-5.3),
 * comparació de recomptes, coincidència de candidatures, àmbits i permisos de coordinació,
 * triatge i escalat, cobertura i alertes del war room (§5.4-5.5), missatge curt (pla C),
 * calendari legal (§2), elegibilitat d'interventors, D'Hondt (LOREG 163, 179, 180) i mostra PVT.
 */

import type {
  DiaDEstatActa,
  DiaDEstatTriatge,
  DiaDGravetat,
  DiaDNivellAmbit,
  DiaDPrioritat,
  DiaDRolPersona,
  DiaDTipusEleccio,
  DiaDTipusSollicitud,
  DiaDTorn,
} from "@prisma/client";

// ═══════════════════════════════════════════════════════════════════════════
// Utilitats de text
// ═══════════════════════════════════════════════════════════════════════════

/** Majúscules, sense accents ni signes (per comparar sigles i noms). */
export function normalitzaText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/·/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

function compacte(s: string): string {
  return normalitzaText(s).replace(/\s+/g, "");
}

/** Distància d'edició amb transposicions (Damerau, variant OSA): per a sigles i noms curts. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

// ═══════════════════════════════════════════════════════════════════════════
// Codis: INE, mesa, DNI/NIE
// ═══════════════════════════════════════════════════════════════════════════

/** Províncies de Catalunya (INE). */
export const PROVINCIES_CATALUNYA = ["08", "17", "25", "43"] as const;
export const NOM_PROVINCIA: Record<string, string> = { "08": "Barcelona", "17": "Girona", "25": "Lleida", "43": "Tarragona" };

/** Codi INE de municipi (5 xifres, província 01-52). `nomesCatalunya` restringeix a 08/17/25/43. */
export function validaIne(ine: string | null | undefined, opts: { nomesCatalunya?: boolean } = {}): boolean {
  if (!ine || !/^\d{5}$/.test(ine)) return false;
  const prov = Number(ine.slice(0, 2));
  if (prov < 1 || prov > 52) return false;
  if (opts.nomesCatalunya && !(PROVINCIES_CATALUNYA as readonly string[]).includes(ine.slice(0, 2))) return false;
  return true;
}

/** Completa un INE escrit sense zeros a l'esquerra (p. ex. 8019 → "08019"). */
export function normalitzaIne(v: string | number | null | undefined): string | null {
  if (v == null) return null;
  const s = String(v).trim().replace(/\D/g, "");
  if (!s || s.length > 6) return null;
  // Alguns fitxers porten el dígit de control de l'INE (6 xifres): es descarta
  const cinc = s.length === 6 ? s.slice(0, 5) : s.padStart(5, "0");
  return validaIne(cinc) ? cinc : null;
}

export interface CodiMesa {
  provincia: string;
  municipiIne: string;
  districte: string;
  seccio: string;
  mesa: string;
  /** Format canònic PP-MMM-DD-SSS-L */
  codi: string;
}

/** Codi canònic PP-MMM-DD-SSS-L a partir de les parts. */
export function codiMesa(m: { municipiIne: string; districte: string; seccio: string; mesa: string }): string {
  return `${m.municipiIne.slice(0, 2)}-${m.municipiIne.slice(2)}-${m.districte}-${m.seccio}-${m.mesa}`;
}

/**
 * Normalitza un codi de mesa escrit de moltes maneres:
 * "08-019-01-001-A", "0801901001A", "08 019 02 015 B", "08019-1-1-a", "08019 01 001 U".
 * Retorna null si no és interpretable.
 */
export function normalitzaCodiMesa(raw: string | null | undefined): CodiMesa | null {
  if (!raw) return null;
  const s = raw.trim().toUpperCase();
  let prov: string, mun: string, dist: string, secc: string, lletra: string;
  const compact = s.replace(/[\s\-_./]+/g, "");
  const mCompact = compact.match(/^(\d{2})(\d{3})(\d{2})(\d{3})([A-Z])$/);
  if (mCompact) {
    [, prov, mun, dist, secc, lletra] = mCompact;
  } else {
    const parts = s.split(/[\s\-_./]+/).filter(Boolean);
    if (parts.length === 5 && /^\d{1,2}$/.test(parts[0])) {
      [prov, mun, dist, secc, lletra] = parts;
    } else if (parts.length === 4 && /^\d{4,5}$/.test(parts[0])) {
      const ine = parts[0].padStart(5, "0");
      prov = ine.slice(0, 2);
      mun = ine.slice(2);
      [, dist, secc, lletra] = parts;
    } else {
      return null;
    }
    if (!/^\d{1,2}$/.test(prov) || !/^\d{1,3}$/.test(mun) || !/^\d{1,2}$/.test(dist) || !/^\d{1,3}$/.test(secc) || !/^[A-Z]$/.test(lletra)) {
      return null;
    }
    prov = prov.padStart(2, "0");
    mun = mun.padStart(3, "0");
    dist = dist.padStart(2, "0");
    secc = secc.padStart(3, "0");
  }
  const municipiIne = `${prov}${mun}`;
  if (!validaIne(municipiIne)) return null;
  const r = { provincia: prov, municipiIne, districte: dist, seccio: secc, mesa: lletra };
  return { ...r, codi: codiMesa(r) };
}

const LLETRES_DNI = "TRWAGMYFPDXBNJZSQVHLCKE";

/** Normalitza un DNI/NIE (majúscules, sense espais ni guions). */
export function normalitzaDocument(raw: string | null | undefined): string {
  return (raw ?? "").toUpperCase().replace(/[\s\-.]/g, "");
}

/** DNI espanyol (8 xifres + lletra de control). */
export function validaDni(raw: string | null | undefined): boolean {
  const s = normalitzaDocument(raw);
  const m = s.match(/^(\d{8})([A-Z])$/);
  if (!m) return false;
  return LLETRES_DNI[Number(m[1]) % 23] === m[2];
}

/** NIE (X/Y/Z + 7 xifres + lletra de control). */
export function validaNie(raw: string | null | undefined): boolean {
  const s = normalitzaDocument(raw);
  const m = s.match(/^([XYZ])(\d{7})([A-Z])$/);
  if (!m) return false;
  const num = Number(`${"XYZ".indexOf(m[1])}${m[2]}`);
  return LLETRES_DNI[num % 23] === m[3];
}

export function validaDniNie(raw: string | null | undefined): boolean {
  return validaDni(raw) || validaNie(raw);
}

/** Màscara d'un document a partir dels 4 darrers caràcters: "***234X". */
export function mascaraDni(final4: string | null | undefined): string | null {
  return final4 ? `***${final4}` : null;
}

/** Màscara d'un telèfon: "6•••••••12" (sense el prefix internacional 34 dels números desats en E.164). */
export function mascaraTelefon(tel: string | null | undefined): string | null {
  if (!tel) return null;
  let d = tel.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("34")) d = d.slice(2);
  if (d.length < 4) return "•••";
  return `${d.slice(0, 1)}${"•".repeat(Math.max(0, d.length - 3))}${d.slice(-2)}`;
}

/** Normalitza un telèfon (E.164 sense "+"; per defecte prefix 34). Null si no sembla un telèfon. */
export function normalitzaTelefon(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (d.length === 9) d = `34${d}`;
  d = d.replace(/\D/g, "");
  return d.length >= 9 && d.length <= 15 ? d : null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Hora local (Europe/Madrid) i calendari
// ═══════════════════════════════════════════════════════════════════════════

export const ZONA_HORARIA = "Europe/Madrid";

/** Diferència (minuts) de la zona respecte UTC en un instant. */
function offsetMinuts(date: Date, tz = ZONA_HORARIA): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p = Object.fromEntries(dtf.formatToParts(date).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return Math.round((asUtc - date.getTime()) / 60000);
}

/** Data (YYYY-MM-DD) d'un Date de Prisma @db.Date (UTC a mitjanit) o d'un string. */
export function dataIso(d: Date | string): string {
  if (typeof d === "string") return d.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

/** Instant corresponent a una data i hora locals de Catalunya ("2027-05-23", "08:15"). */
export function instantLocal(data: Date | string, hhmm: string): Date {
  const [y, m, d] = dataIso(data).split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const off = offsetMinuts(guess);
  const r = new Date(guess.getTime() - off * 60000);
  // Correcció en canvis d'horari
  const off2 = offsetMinuts(r);
  return off2 === off ? r : new Date(guess.getTime() - off2 * 60000);
}

/** "HH:mm" local d'un instant. */
export function horaLocal(date: Date): string {
  return new Intl.DateTimeFormat("ca-ES", { timeZone: ZONA_HORARIA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}

/** Data local (YYYY-MM-DD) d'un instant. */
export function dataLocal(date: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: ZONA_HORARIA, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(date)
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day}`;
}

function sumaDies(data: Date | string, dies: number): string {
  const [y, m, d] = dataIso(data).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + dies)).toISOString().slice(0, 10);
}

export interface FitaCalendari {
  id: string;
  /** Dies respecte del dia de la votació (T) */
  offsetDies: number;
  data: string;
  hora?: string;
  titol: string;
  base: string;
  accio: string;
  critica: boolean;
}

/**
 * Calendari automàtic de terminis (A-funcional §2). És orientatiu: el calendari
 * oficial de la JEC el pot modificar.
 */
export function calendariEleccio(data: Date | string, tipus: DiaDTipusEleccio): FitaCalendari[] {
  const eur = tipus === "EUROPEES";
  const f = (id: string, offsetDies: number, titol: string, base: string, accio: string, critica = false, hora?: string): FitaCalendari => ({
    id,
    offsetDies,
    data: sumaDies(data, offsetDies),
    hora,
    titol,
    base,
    accio,
    critica,
  });
  return [
    f("VOT_CORREU_SOLLICITUD", -10, "Últim dia per sol·licitar el vot per correu", "LOREG 72.a, 79.1", "Recordar-ho als interventors desplaçats", true),
    f("SONDEIGS", -5, "Prohibida la difusió de sondeigs (fins al dia de la votació)", "LOREG 69.7", "No difondre enquestes internes"),
    f("VOT_CORREU_ENVIAMENT", -4, "Últim dia per enviar el vot per correu", "LOREG 73.3", "Recordatori als interventors desplaçats", true),
    f("NOMENAMENT_INTERVENTORS", -3, "Nomenament d'interventors i lliurament de talons a la JEZ", "LOREG 78.1-2", "A partir de demà no es poden afegir interventors (només apoderats)", true),
    f("APODERATS", -3, "Formalització d'apoderats (notari o secretari de la JEZ/JEP)", "LOREG 76.2", "Tancar els apoderaments"),
    f("REFLEXIO", -1, "Jornada de reflexió", "LOREG 53, 144.1.a", "Només comunicació interna operativa; lliurar els kits"),
    f("ARRIBADA", 0, "Arribada d'interventors i apoderats", "LOREG 80-82", "Tothom al local", true, "07:45"),
    f("CONSTITUCIO", 0, "Acta de constitució de la mesa", "LOREG 83", "Interventor present abans de les 8:30", true, "08:30"),
    f("OBERTURA", 0, "Comença la votació", "LOREG 84.1", "Marcar l'inici", true, "09:00"),
    f("NOVA_VOTACIO", 0, "Límit de constitució de la mesa (si no, nova votació)", "LOREG 80.5", "Avisar la JEZ", false, "10:00"),
    f("TANCAMENT", 0, "Tancament de la votació i escrutini", "LOREG 88, 95", "Els dos interventors presents a l'escrutini", true, "20:00"),
    ...(eur ? [f("DIFUSIO_EUR", 0, "Cap difusió de resultats abans de les 23:00", "Acta electoral europea art. 10.2", "No publicar res", true, "23:00")] : []),
    f("ESCRUTINI_GENERAL", 5, "Escrutini general", "LOREG 103.1", "Apoderats acreditats davant la Junta, amb les còpies d'acta", true, "10:00"),
    f("RECLAMACIONS", eur ? 7 : 6, `Reclamacions a la Junta (${eur ? "2 dies" : "1 dia"} des de l'escrutini; data orientativa)`, eur ? "LOREG 223.2" : "LOREG 108.2", "Plantilla T-08", true),
    f("FI_ESCRUTINI", 8, "Data límit de conclusió de l'escrutini general", "LOREG 107.2", "Seguiment"),
    ...(tipus === "MUNICIPALS" ? [f("CONSTITUCIO_AJUNTAMENTS", 20, "Constitució dels ajuntaments", "LOREG 195.1", "Seguiment")] : []),
  ];
}

/** Cert si ja no es poden nomenar interventors (passat el dia T-3, art. 78.1). */
export function terminiInterventorsTancat(data: Date | string, now: Date): boolean {
  const limit = instantLocal(sumaDies(data, -2), "00:00");
  return now.getTime() >= limit.getTime();
}

/** Moment a partir del qual es poden difondre resultats (N-05): tancament o 23:00 a les europees. */
export function momentDifusioResultats(eleccio: { data: Date | string; tipus: DiaDTipusEleccio; horaTancament: string }): Date {
  return instantLocal(eleccio.data, eleccio.tipus === "EUROPEES" ? "23:00" : eleccio.horaTancament);
}

export function potDifondreResultats(eleccio: { data: Date | string; tipus: DiaDTipusEleccio; horaTancament: string }, now: Date): boolean {
  return now.getTime() >= momentDifusioResultats(eleccio).getTime();
}

/** Hores de control de la participació per defecte (§5.5). */
export function horesAvancPerDefecte(tipus: DiaDTipusEleccio): string[] {
  return tipus === "PARLAMENT" ? ["13:00", "18:00", "20:00"] : ["11:00", "14:00", "18:00", "20:00"];
}

// ═══════════════════════════════════════════════════════════════════════════
// Candidatures
// ═══════════════════════════════════════════════════════════════════════════

export interface CandidaturaRef {
  id: string;
  sigles: string;
  nom?: string | null;
  sinonims?: string[] | null;
  propia?: boolean;
  ordre?: number;
}

/**
 * Troba la candidatura a què es refereix un text (sigles, nom o sinònim), tolerant
 * accents, puntuació i una errada de tecleig en textos de ≥4 lletres.
 */
export function matchCandidatura<T extends CandidaturaRef>(text: string | null | undefined, candidatures: readonly T[]): T | null {
  if (!text) return null;
  const t = compacte(text);
  if (!t) return null;
  for (const c of candidatures) if (compacte(c.sigles) === t) return c;
  for (const c of candidatures) if ((c.sinonims ?? []).some((s) => compacte(s) === t)) return c;
  for (const c of candidatures) if (c.nom && compacte(c.nom) === t) return c;
  if (t.length >= 4) {
    const per = candidatures
      .map((c) => ({
        c,
        d: Math.min(levenshtein(compacte(c.sigles), t), ...(c.sinonims ?? []).map((s) => levenshtein(compacte(s), t)), c.nom ? levenshtein(compacte(c.nom), t) : 99),
      }))
      .filter((x) => x.d <= 1)
      .sort((a, b) => a.d - b.d);
    if (per.length === 1 || (per.length > 1 && per[0].d < per[1].d)) return per[0].c;
  }
  // Nom que conté el text (p. ex. "Aliança" → "Aliança Catalana")
  if (t.length >= 5) {
    const cont = candidatures.filter((c) => c.nom && compacte(c.nom).includes(t));
    if (cont.length === 1) return cont[0];
  }
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Acta: validació aritmètica (§5.2) i coherència (§5.3)
// ═══════════════════════════════════════════════════════════════════════════

export type GravetatRegla = "S1" | "S2" | "S3" | "S4";

export interface ProblemaActa {
  /** V-01…V-10 (errors) o C-01…C-15 / P-01 (avisos) */
  id: string;
  nivell: "ERROR" | "AVIS";
  gravetat: GravetatRegla;
  missatge: string;
  camp?: string;
  diferencia?: number;
  candidaturaId?: string;
}

export interface LiniaActa {
  candidaturaId?: string | null;
  /** Text de la fila (si no s'ha pogut associar a una candidatura) */
  sigles?: string | null;
  vots: number | null;
}

export interface ValorsActa {
  /** E_cens: electors segons la llista del cens */
  electors?: number | null;
  /** C_cert: certificacions censals i sentències */
  certificacions?: number | null;
  /** E_total si l'acta el porta */
  electorsTotal?: number | null;
  votants: number | null;
  /** I_nc: interventors que han votat sense ser al cens de la mesa */
  interventorsNoCensats?: number | null;
  nuls: number | null;
  blanc: number | null;
  /** VVal si l'acta el porta */
  valids?: number | null;
  /** VCand si l'acta el porta */
  vCandidatures?: number | null;
  linies: LiniaActa[];
}

export interface ContextValidacio {
  tipus?: DiaDTipusEleccio;
  /** Candidatures proclamades a la circumscripció, en ordre */
  candidatures?: CandidaturaRef[];
  /** E_cens_oficial de la mesa (pre-carregat) */
  electorsOficial?: number | null;
  /** Població del municipi (llista oberta si ≤250 a municipals) */
  poblacio?: number | null;
  /** Darrer número de la llista numerada (C-01) */
  votantsLlista?: number | null;
  /** C-08 */
  maxCertificacions?: number;
  /** Vots per correu introduïts i sol·licituds conegudes (C-12) */
  votsCorreu?: number | null;
  sollicitudsCorreu?: number | null;
  /** Actes d'altres meses (C-14) */
  altresActes?: { mesaId: string; vector: number[] }[];
  /** Quota històrica d'AC a la mesa (0-1) per a C-15 */
  quotaHistoricaPropia?: number | null;
}

export interface ResultatValidacio {
  ok: boolean;
  errors: ProblemaActa[];
  avisos: ProblemaActa[];
  suma: { candidatures: number; valids: number; total: number };
  participacio: number | null;
}

function esEnterNoNegatiu(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0;
}

/** Màxim de marques per papereta en llistes obertes; null si és llista tancada. */
export function marquesMaximes(tipus: DiaDTipusEleccio | undefined, poblacio: number | null | undefined): number | null {
  if (tipus === "MUNICIPALS" && poblacio != null && poblacio <= 250) return poblacio <= 100 ? 2 : 4;
  return null;
}

/** Validació aritmètica d'una acta d'escrutini. La IA mai valida: només aquesta funció i una persona. */
export function validaAritmetica(v: ValorsActa, ctx: ContextValidacio = {}): ResultatValidacio {
  const errors: ProblemaActa[] = [];
  const avisos: ProblemaActa[] = [];
  const err = (p: Omit<ProblemaActa, "nivell">) => errors.push({ ...p, nivell: "ERROR" });
  const avis = (p: Omit<ProblemaActa, "nivell">) => avisos.push({ ...p, nivell: "AVIS" });

  // V-01: enters ≥ 0
  const obligatoris: [string, unknown][] = [
    ["votants", v.votants],
    ["nuls", v.nuls],
    ["blanc", v.blanc],
  ];
  const opcionals: [string, unknown][] = [
    ["electors", v.electors],
    ["certificacions", v.certificacions],
    ["electorsTotal", v.electorsTotal],
    ["interventorsNoCensats", v.interventorsNoCensats],
    ["valids", v.valids],
    ["vCandidatures", v.vCandidatures],
  ];
  const campsMalament = [
    ...obligatoris.filter(([, x]) => !esEnterNoNegatiu(x)).map(([k]) => k),
    ...opcionals.filter(([, x]) => x != null && !esEnterNoNegatiu(x)).map(([k]) => k),
    ...v.linies.filter((l) => !esEnterNoNegatiu(l.vots)).map((l) => `candidatura:${l.candidaturaId ?? l.sigles ?? "?"}`),
  ];
  if (campsMalament.length) {
    err({ id: "V-01", gravetat: "S1", missatge: "Hi ha camps buits o no numèrics", camp: campsMalament.join(",") });
  }

  const n = (x: number | null | undefined) => (esEnterNoNegatiu(x) ? x : 0);
  const sumaCand = v.linies.reduce((a, l) => a + n(l.vots), 0);
  const valids = n(v.blanc) + sumaCand;
  const total = n(v.nuls) + valids;
  const maxMarques = marquesMaximes(ctx.tipus, ctx.poblacio);

  // V-02: V = N + B + Σc (llistes tancades)
  if (maxMarques == null && esEnterNoNegatiu(v.votants) && v.votants !== total) {
    err({
      id: "V-02",
      gravetat: "S1",
      missatge: `Votants ≠ nuls + blancs + vots a candidatures (diferència ${total - v.votants})`,
      camp: "votants",
      diferencia: total - v.votants,
    });
  }
  // V-03
  if (maxMarques == null && esEnterNoNegatiu(v.valids) && v.valids !== valids) {
    err({ id: "V-03", gravetat: "S1", missatge: "Vots vàlids mal sumats", camp: "valids", diferencia: valids - v.valids });
  }
  // V-04
  if (maxMarques == null && esEnterNoNegatiu(v.vCandidatures) && v.vCandidatures !== sumaCand) {
    err({ id: "V-04", gravetat: "S1", missatge: "Total a candidatures mal sumat", camp: "vCandidatures", diferencia: sumaCand - v.vCandidatures });
  }
  // V-05
  if (esEnterNoNegatiu(v.electorsTotal) && esEnterNoNegatiu(v.electors)) {
    const esperat = v.electors + n(v.certificacions);
    if (v.electorsTotal !== esperat) {
      err({ id: "V-05", gravetat: "S2", missatge: "Total d'electors mal sumat", camp: "electorsTotal", diferencia: esperat - v.electorsTotal });
    }
  }
  // V-06: V ≤ E_cens + C_cert + I_nc
  const electorsRef = esEnterNoNegatiu(v.electors) ? v.electors : esEnterNoNegatiu(ctx.electorsOficial) ? ctx.electorsOficial : null;
  if (electorsRef != null && esEnterNoNegatiu(v.votants)) {
    const maxim = electorsRef + n(v.certificacions) + n(v.interventorsNoCensats);
    if (v.votants > maxim) {
      err({
        id: "V-06",
        gravetat: "S1",
        missatge: "Més votants que electors — art. 105.4: la Junta no computarà l'acta si no és error material",
        camp: "votants",
        diferencia: v.votants - maxim,
      });
    }
  }
  // V-07 / V-08: llistes obertes
  if (maxMarques != null && esEnterNoNegatiu(v.votants)) {
    const paperetesValides = v.votants - n(v.nuls) - n(v.blanc);
    if (sumaCand > maxMarques * Math.max(0, paperetesValides)) {
      err({ id: "V-08", gravetat: "S1", missatge: "Més marques de les possibles", camp: "linies", diferencia: sumaCand - maxMarques * paperetesValides });
    }
  }
  // V-09: candidatures de l'acta = proclamades
  if (ctx.candidatures?.length) {
    const desconegudes = v.linies.filter((l) => !l.candidaturaId || !ctx.candidatures!.some((c) => c.id === l.candidaturaId));
    const absents = ctx.candidatures.filter((c) => !v.linies.some((l) => l.candidaturaId === c.id));
    if (desconegudes.length || absents.length) {
      err({
        id: "V-09",
        gravetat: "S1",
        missatge: "L'acta no correspon a aquest municipi/circumscripció o hi falta una fila",
        camp: [...desconegudes.map((l) => l.sigles ?? l.candidaturaId ?? "?"), ...absents.map((c) => c.sigles)].join(","),
      });
    }
  }
  // V-10: cens de l'acta = oficial
  if (esEnterNoNegatiu(v.electors) && esEnterNoNegatiu(ctx.electorsOficial) && v.electors !== ctx.electorsOficial) {
    err({ id: "V-10", gravetat: "S2", missatge: "Cens de l'acta ≠ cens oficial de la mesa", camp: "electors", diferencia: v.electors - ctx.electorsOficial });
  }

  // ── Coherència (avisos) ──
  if (esEnterNoNegatiu(ctx.votantsLlista) && esEnterNoNegatiu(v.votants) && ctx.votantsLlista !== v.votants) {
    avis({ id: "C-01", gravetat: "S1", missatge: "Votants de l'acta ≠ llista numerada", camp: "votants", diferencia: v.votants - ctx.votantsLlista });
  }
  if (esEnterNoNegatiu(v.certificacions) && v.certificacions > (ctx.maxCertificacions ?? 5)) {
    avis({ id: "C-08", gravetat: "S3", missatge: "Moltes certificacions censals", camp: "certificacions" });
  }
  if (esEnterNoNegatiu(v.interventorsNoCensats) && ctx.candidatures?.length && v.interventorsNoCensats > 2 * ctx.candidatures.length) {
    avis({ id: "C-09", gravetat: "S3", missatge: "Massa interventors no censats", camp: "interventorsNoCensats" });
  }
  if (esEnterNoNegatiu(ctx.votsCorreu) && esEnterNoNegatiu(ctx.sollicitudsCorreu) && ctx.votsCorreu > ctx.sollicitudsCorreu) {
    avis({ id: "C-12", gravetat: "S2", missatge: "Més vots per correu que sol·licituds" });
  }
  if (ctx.altresActes?.length) {
    const vec = vectorActa(v);
    const dup = ctx.altresActes.find((a) => a.vector.length === vec.length && a.vector.every((x, i) => x === vec[i]));
    if (dup && vec.some((x) => x > 0)) avis({ id: "C-14", gravetat: "S2", missatge: "Acta duplicada? Coincideix exactament amb una altra mesa" });
  }
  const propia = ctx.candidatures?.find((c) => c.propia);
  if (propia && ctx.quotaHistoricaPropia != null && ctx.quotaHistoricaPropia > 0.02) {
    const l = v.linies.find((x) => x.candidaturaId === propia.id);
    if (l && l.vots === 0) avis({ id: "C-15", gravetat: "S1", missatge: `Zero vots de ${propia.sigles}: sospitós segons l'històric`, candidaturaId: propia.id });
  }
  let participacio: number | null = null;
  if (electorsRef && esEnterNoNegatiu(v.votants)) {
    participacio = v.votants / (electorsRef + n(v.certificacions));
    if (participacio < 0.1) avis({ id: "P-01", gravetat: "S3", missatge: "Participació inusual (<10%), comprova-ho", camp: "votants" });
  }

  return { ok: errors.length === 0, errors, avisos, suma: { candidatures: sumaCand, valids, total }, participacio };
}

/** Vector numèric d'una acta per comparar-ne duplicats (votants, nuls, blanc, vots ordenats per candidatura). */
export function vectorActa(v: ValorsActa): number[] {
  const linies = [...v.linies].sort((a, b) => String(a.candidaturaId ?? a.sigles).localeCompare(String(b.candidaturaId ?? b.sigles)));
  return [v.votants ?? -1, v.nuls ?? -1, v.blanc ?? -1, ...linies.map((l) => l.vots ?? -1)];
}

// ═══════════════════════════════════════════════════════════════════════════
// Comparació de recomptes (C-02, C-03, C-04, C-06)
// ═══════════════════════════════════════════════════════════════════════════

export interface RecompteComparable {
  votants?: number | null;
  nuls: number | null;
  blanc: number | null;
  /** candidaturaId → vots */
  vots: Record<string, number>;
  /** Recompte parcial (l'interventor s'ha perdut): tolerància a C-03 */
  parcial?: boolean;
}

export interface Diferencia {
  camp: string;
  candidaturaId?: string;
  a: number | null;
  b: number | null;
  diferencia: number;
}

export interface ResultatComparacio {
  coincideix: boolean;
  diferencies: Diferencia[];
  problemes: ProblemaActa[];
  /** Possibles transposicions de files (C-04) */
  transposicions: { a: string; b: string }[];
}

/**
 * Compara dos recomptes de la mateixa mesa (p. ex. a = acta, b = recompte paral·lel o
 * provisional). `codiFont` decideix el codi de la regla: "PARALLEL" → C-02/C-03,
 * "PROVISIONAL" → C-06.
 */
export function comparaRecomptes(
  a: RecompteComparable,
  b: RecompteComparable,
  opts: { propiaId?: string | null; candidatures?: CandidaturaRef[]; codiFont?: "PARALLEL" | "PROVISIONAL"; tolerancia?: number } = {}
): ResultatComparacio {
  const diferencies: Diferencia[] = [];
  const problemes: ProblemaActa[] = [];
  const tol = b.parcial || a.parcial ? opts.tolerancia ?? 2 : 0;
  const etiqueta = (id: string) => opts.candidatures?.find((c) => c.id === id)?.sigles ?? id;
  for (const camp of ["votants", "nuls", "blanc"] as const) {
    const x = a[camp];
    const y = b[camp];
    if (x != null && y != null && x !== y) diferencies.push({ camp, a: x, b: y, diferencia: x - y });
  }
  const ids = Array.from(new Set([...Object.keys(a.vots), ...Object.keys(b.vots)]));
  for (const id of ids) {
    const x = a.vots[id] ?? 0;
    const y = b.vots[id] ?? 0;
    if (x !== y) diferencies.push({ camp: "candidatura", candidaturaId: id, a: x, b: y, diferencia: x - y });
  }
  const provisional = opts.codiFont === "PROVISIONAL";
  const nomCamp: Record<string, string> = { votants: "votants", nuls: "nuls", blanc: "vots en blanc" };
  for (const d of diferencies) {
    if (d.camp !== "candidatura") {
      // Votants, nuls i blancs també compten (els blancs entren al càlcul del llindar i un nul mal
      // qualificat és motiu de reclamació, art. 96-97): abans només es comparaven les candidatures
      const signe = `${d.diferencia > 0 ? "+" : ""}${d.diferencia}`;
      if (provisional) problemes.push({ id: "C-06", nivell: "AVIS", gravetat: "S1", missatge: `Discrepància amb resultats provisionals a ${nomCamp[d.camp]} (${signe})`, camp: d.camp, diferencia: d.diferencia });
      else if (Math.abs(d.diferencia) > tol) problemes.push({ id: "C-03", nivell: "AVIS", gravetat: "S2", missatge: `Diferència a ${nomCamp[d.camp]} respecte del recompte paral·lel (${signe})`, camp: d.camp, diferencia: d.diferencia });
      continue;
    }
    if (provisional) {
      problemes.push({ id: "C-06", nivell: "AVIS", gravetat: "S1", missatge: `Discrepància amb resultats provisionals a ${etiqueta(d.candidaturaId!)} (${d.diferencia > 0 ? "+" : ""}${d.diferencia})`, candidaturaId: d.candidaturaId, diferencia: d.diferencia });
    } else if (opts.propiaId && d.candidaturaId === opts.propiaId) {
      problemes.push({ id: "C-02", nivell: "AVIS", gravetat: "S1", missatge: `Vots de ${etiqueta(d.candidaturaId)} a l'acta ≠ recompte paral·lel (${d.diferencia > 0 ? "+" : ""}${d.diferencia})`, candidaturaId: d.candidaturaId, diferencia: d.diferencia });
    } else if (Math.abs(d.diferencia) > tol) {
      problemes.push({ id: "C-03", nivell: "AVIS", gravetat: "S2", missatge: `Diferència a ${etiqueta(d.candidaturaId!)} (${d.diferencia > 0 ? "+" : ""}${d.diferencia})`, candidaturaId: d.candidaturaId, diferencia: d.diferencia });
    }
  }
  // C-04: transposició de dues files
  const transposicions: { a: string; b: string }[] = [];
  const ordre = opts.candidatures?.map((c) => c.id) ?? ids;
  const difIds = diferencies.filter((d) => d.camp === "candidatura").map((d) => d.candidaturaId!);
  if (difIds.length === 2) {
    const [p, q] = difIds;
    if ((a.vots[p] ?? 0) === (b.vots[q] ?? 0) && (a.vots[q] ?? 0) === (b.vots[p] ?? 0)) {
      transposicions.push({ a: p, b: q });
      const contigues = Math.abs(ordre.indexOf(p) - ordre.indexOf(q)) === 1;
      problemes.push({
        id: "C-04",
        nivell: "AVIS",
        gravetat: "S1",
        missatge: `Possible transposició entre ${etiqueta(p)} i ${etiqueta(q)}${contigues ? " (files contigües)" : ""}`,
      });
    }
  }
  return { coincideix: diferencies.length === 0, diferencies, problemes, transposicions };
}

/** Converteix valors d'acta (amb línies) a recompte comparable. */
export function aRecompteComparable(v: ValorsActa, parcial = false): RecompteComparable {
  const vots: Record<string, number> = {};
  for (const l of v.linies) if (l.candidaturaId && esEnterNoNegatiu(l.vots)) vots[l.candidaturaId] = (vots[l.candidaturaId] ?? 0) + l.vots;
  return { votants: v.votants, nuls: v.nuls, blanc: v.blanc, vots, parcial };
}

/**
 * Estat resultant d'una acta després de la lectura IA o d'una revisió.
 * - La IA mai valida: sense revisió humana, com a molt PENDENT_REVISIO.
 * - Errors aritmètics o discrepàncies amb el recompte paral·lel → AMB_DISCREPANCIES.
 * - Amb revisió humana: VALIDADA si no hi ha discrepàncies, o si ja hi ha prou validacions
 *   independents (doble validació, principi dels 4 ulls).
 */
export function estatActaResultant(input: {
  validacio: Pick<ResultatValidacio, "errors" | "avisos">;
  comparacions?: Pick<ResultatComparacio, "problemes">[];
  validacionsHumanes?: number;
  validacionsRequerides?: number;
  rebutjada?: boolean;
}): DiaDEstatActa {
  if (input.rebutjada) return "REBUTJADA";
  const discrepancia =
    input.validacio.errors.length > 0 ||
    (input.comparacions ?? []).some((c) => c.problemes.some((p) => p.gravetat === "S1" || p.gravetat === "S2"));
  const humanes = input.validacionsHumanes ?? 0;
  if (humanes === 0) return discrepancia ? "AMB_DISCREPANCIES" : "PENDENT_REVISIO";
  const requerides = discrepancia ? Math.max(2, input.validacionsRequerides ?? 2) : 1;
  return humanes >= requerides ? "VALIDADA" : "AMB_DISCREPANCIES";
}

// ═══════════════════════════════════════════════════════════════════════════
// Àmbits i permisos de coordinació
// ═══════════════════════════════════════════════════════════════════════════

export const ORDRE_NIVELLS: readonly DiaDNivellAmbit[] = ["COLEGI", "MUNICIPI", "COMARCA", "VEGUERIA", "NACIONAL"];

export function rangNivell(n: DiaDNivellAmbit): number {
  return ORDRE_NIVELLS.indexOf(n);
}

export const ETIQUETA_NIVELL: Record<DiaDNivellAmbit, string> = {
  COLEGI: "Col·legi",
  MUNICIPI: "Municipi",
  COMARCA: "Comarca",
  VEGUERIA: "Vegueria",
  NACIONAL: "Nacional",
};

export interface Ubicacio {
  mesaId?: string | null;
  colegiId?: string | null;
  municipiIne?: string | null;
  comarcaCodi?: string | null;
  vegueriaCodi?: string | null;
}

export interface Ambit {
  nivell: DiaDNivellAmbit;
  colegiId?: string | null;
  municipiIne?: string | null;
  comarcaCodi?: string | null;
  vegueriaCodi?: string | null;
}

/** Referència (codi) de l'àmbit segons el nivell. */
export function refAmbit(a: Ambit): string | null {
  switch (a.nivell) {
    case "COLEGI":
      return a.colegiId ?? null;
    case "MUNICIPI":
      return a.municipiIne ?? null;
    case "COMARCA":
      return a.comarcaCodi ?? null;
    case "VEGUERIA":
      return a.vegueriaCodi ?? null;
    default:
      return null;
  }
}

/** Cadena d'àmbits d'una ubicació, de baix a dalt (els nivells sense codi s'ometen). */
export function cadenaAmbits(u: Ubicacio): Ambit[] {
  const out: Ambit[] = [];
  if (u.colegiId) out.push({ nivell: "COLEGI", colegiId: u.colegiId });
  if (u.municipiIne) out.push({ nivell: "MUNICIPI", municipiIne: u.municipiIne });
  if (u.comarcaCodi) out.push({ nivell: "COMARCA", comarcaCodi: u.comarcaCodi });
  if (u.vegueriaCodi) out.push({ nivell: "VEGUERIA", vegueriaCodi: u.vegueriaCodi });
  out.push({ nivell: "NACIONAL" });
  return out;
}

/** La ubicació cau dins l'àmbit? */
export function dinsAmbit(a: Ambit, u: Ubicacio): boolean {
  switch (a.nivell) {
    case "NACIONAL":
      return true;
    case "VEGUERIA":
      return !!a.vegueriaCodi && a.vegueriaCodi === u.vegueriaCodi;
    case "COMARCA":
      return !!a.comarcaCodi && a.comarcaCodi === u.comarcaCodi;
    case "MUNICIPI":
      return !!a.municipiIne && a.municipiIne === u.municipiIne;
    case "COLEGI":
      return !!a.colegiId && a.colegiId === u.colegiId;
  }
}

/** L'àmbit `fill` està contingut a `pare` (per evitar que un coordinador ampliï el seu àmbit). */
export function ambitContingut(pare: Ambit, fill: Ambit & { ubicacio?: Ubicacio }): boolean {
  if (pare.nivell === "NACIONAL") return true;
  if (rangNivell(fill.nivell) > rangNivell(pare.nivell)) return false;
  if (fill.nivell === pare.nivell) return refAmbit(fill) === refAmbit(pare);
  return fill.ubicacio ? dinsAmbit(pare, fill.ubicacio) : false;
}

export interface ElementTriatge extends Ubicacio {
  id: string;
  kind: "INCIDENCIA" | "SOLLICITUD";
  estat: DiaDEstatTriatge;
  nivellActual: DiaDNivellAmbit;
  prioritat: DiaDPrioritat;
  creadaPerPersonaId?: string | null;
  assignadaAId?: string | null;
}

export interface ActorAmbit {
  personaId?: string | null;
  /** Clau d'assignació (personaId o "u:<userId>") */
  clauAssignacio?: string | null;
  ambits: Ambit[];
  /** Usuari de Clio amb diad.warroom (VIEW) */
  warroom?: boolean;
  /** Usuari de Clio amb diad.warroom EDIT (triatge nacional) */
  warroomEdit?: boolean;
}

/** Pot veure l'element (incidència o sol·licitud)? */
export function potVeure(actor: ActorAmbit, el: ElementTriatge): boolean {
  if (actor.warroom || actor.warroomEdit) return true;
  if (actor.personaId && el.creadaPerPersonaId === actor.personaId) return true;
  if (actor.clauAssignacio && el.assignadaAId === actor.clauAssignacio) return true;
  return actor.ambits.some((a) => dinsAmbit(a, el));
}

export type AccioTriatge = "prendre" | "assignar" | "estat" | "prioritat" | "escalar" | "retornar" | "respondre" | "nota-interna" | "convertir" | "marques" | "cancellar";

/**
 * Pot actuar sobre l'element? Un coordinador hi actua si l'element és dins el seu
 * àmbit i el nivell actual de l'element no supera el del seu àmbit (un cop escalat
 * a dalt, el de baix el continua veient però no el gestiona, excepte respondre).
 * Retornar només ho pot fer qui és al nivell actual o superior. El creador només
 * pot cancel·lar i respondre.
 */
export function potActuar(actor: ActorAmbit, el: ElementTriatge, accio: AccioTriatge): boolean {
  const esCreador = !!actor.personaId && el.creadaPerPersonaId === actor.personaId;
  if (accio === "cancellar") return esCreador || !!actor.warroomEdit;
  if (actor.warroomEdit) return true;
  const ambitsDins = actor.ambits.filter((a) => dinsAmbit(a, el));
  if (accio === "respondre") return esCreador || ambitsDins.length > 0 || (!!actor.clauAssignacio && el.assignadaAId === actor.clauAssignacio);
  if (!ambitsDins.length) return !!actor.clauAssignacio && el.assignadaAId === actor.clauAssignacio && accio !== "retornar";
  const maxRang = Math.max(...ambitsDins.map((a) => rangNivell(a.nivell)));
  return maxRang >= rangNivell(el.nivellActual);
}

// ═══════════════════════════════════════════════════════════════════════════
// Triatge (màquina d'estats) i prioritat
// ═══════════════════════════════════════════════════════════════════════════

const TRANSICIONS: Record<DiaDEstatTriatge, DiaDEstatTriatge[]> = {
  OBERTA: ["PRESA", "EN_CURS", "RESOLTA", "CANCELLADA", "DESCARTADA"],
  PRESA: ["OBERTA", "EN_CURS", "RESOLTA", "CANCELLADA", "DESCARTADA"],
  EN_CURS: ["OBERTA", "PRESA", "RESOLTA", "CANCELLADA", "DESCARTADA"],
  RESOLTA: ["OBERTA"],
  CANCELLADA: [],
  DESCARTADA: ["OBERTA"],
};

export const ESTATS_OBERTS: readonly DiaDEstatTriatge[] = ["OBERTA", "PRESA", "EN_CURS"];

export function estatObert(e: DiaDEstatTriatge): boolean {
  return ESTATS_OBERTS.includes(e);
}

/** Transicions vàlides des d'un estat (per al desplegable "Estat ▾"). */
export function transicionsValides(estat: DiaDEstatTriatge): DiaDEstatTriatge[] {
  return TRANSICIONS[estat];
}

export type ResultatTransicio = { ok: true; estat: DiaDEstatTriatge } | { ok: false; error: string };

/**
 * Aplica una transició d'estat. RESOLTA i DESCARTADA exigeixen nota (motiu visible a
 * l'interventor); el mateix estat és idempotent.
 */
export function transicioTriatge(actual: DiaDEstatTriatge, desti: DiaDEstatTriatge, nota?: string | null): ResultatTransicio {
  if (actual === desti) return { ok: true, estat: actual };
  if (!TRANSICIONS[actual].includes(desti)) return { ok: false, error: `No es pot passar de ${actual} a ${desti}` };
  if ((desti === "RESOLTA" || desti === "DESCARTADA") && !nota?.trim()) {
    return { ok: false, error: desti === "RESOLTA" ? "Cal indicar què s'ha fet" : "Cal indicar per què es descarta" };
  }
  return { ok: true, estat: desti };
}

export function gravetatDeS(s: GravetatRegla): DiaDGravetat {
  return ({ S1: "CRITICA", S2: "ALTA", S3: "MITJANA", S4: "BAIXA" } as const)[s];
}

const PUJA: Record<DiaDPrioritat, DiaDPrioritat> = { BAIXA: "NORMAL", NORMAL: "ALTA", ALTA: "URGENT", URGENT: "URGENT" };

/**
 * Prioritat per defecte d'una incidència (segons gravetat) o sol·licitud (segons tipus).
 * El context la pot pujar un graó: urgència marcada per l'interventor, escrutini en curs
 * o mesa prioritària.
 */
export function prioritatPerDefecte(
  el: { kind: "INCIDENCIA"; gravetat: DiaDGravetat } | { kind: "SOLLICITUD"; tipus: DiaDTipusSollicitud },
  context: { urgent?: boolean; escrutini?: boolean; mesaPrioritaria?: boolean } = {}
): DiaDPrioritat {
  let p: DiaDPrioritat;
  if (el.kind === "INCIDENCIA") {
    p = ({ CRITICA: "URGENT", ALTA: "ALTA", MITJANA: "NORMAL", BAIXA: "BAIXA" } as const)[el.gravetat];
  } else {
    p = (
      {
        SUBSTITUCIO: "ALTA",
        CONSULTA_LEGAL: "ALTA",
        APODERAT_NECESSARI: "ALTA",
        AJUDA: "NORMAL",
        RELLEU_MENJAR: "NORMAL",
        MATERIAL: "NORMAL",
        TRANSPORT: "NORMAL",
        ACREDITACIO: "ALTA",
        ALTRES: "NORMAL",
      } as const
    )[el.tipus];
    if (context.urgent) p = "URGENT";
  }
  if (context.escrutini || context.mesaPrioritaria) p = PUJA[p];
  return p;
}

const PES_PRIORITAT: Record<DiaDPrioritat, number> = { URGENT: 4, ALTA: 3, NORMAL: 2, BAIXA: 1 };

// ═══════════════════════════════════════════════════════════════════════════
// Escalat i SLA
// ═══════════════════════════════════════════════════════════════════════════

export interface ConfigEscalat {
  /** Minuts sense resposta abans d'escalar */
  minuts: Record<DiaDPrioritat, number>;
  /** SLA de primera resposta (minuts) */
  sla: Record<DiaDPrioritat, number>;
  /** Només escala automàticament amb l'elecció en directe */
  nomesEnDirecte: boolean;
}

export const CONFIG_ESCALAT_DEFECTE: ConfigEscalat = {
  minuts: { URGENT: 3, ALTA: 5, NORMAL: 10, BAIXA: 20 },
  sla: { URGENT: 2, ALTA: 5, NORMAL: 10, BAIXA: 20 },
  nomesEnDirecte: true,
};

/** Configuració efectiva (completa els valors absents amb els de defecte). */
export function configEscalat(raw: unknown): ConfigEscalat {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<{ minuts: Partial<Record<DiaDPrioritat, number>>; sla: Partial<Record<DiaDPrioritat, number>>; nomesEnDirecte: boolean }>;
  const net = (o: Partial<Record<DiaDPrioritat, number>> | undefined, def: Record<DiaDPrioritat, number>) => {
    const out = { ...def };
    for (const k of Object.keys(def) as DiaDPrioritat[]) {
      const v = o?.[k];
      if (typeof v === "number" && Number.isFinite(v) && v >= 1 && v <= 60) out[k] = Math.round(v);
    }
    return out;
  };
  return {
    minuts: net(r.minuts, CONFIG_ESCALAT_DEFECTE.minuts),
    sla: net(r.sla, CONFIG_ESCALAT_DEFECTE.sla),
    nomesEnDirecte: typeof r.nomesEnDirecte === "boolean" ? r.nomesEnDirecte : true,
  };
}

export function calculaEscalaAt(prioritat: DiaDPrioritat, config: ConfigEscalat, now: Date): Date {
  return new Date(now.getTime() + config.minuts[prioritat] * 60_000);
}

export interface CoordinacioActiva extends Ambit {
  personaId: string;
  actiu: boolean;
  principal?: boolean;
  tornInici?: Date | string | null;
  tornFi?: Date | string | null;
}

/** El coordinador és de guàrdia ara (actiu i dins el seu torn, si en té). */
export function deGuardia(c: CoordinacioActiva, now: Date): boolean {
  if (!c.actiu) return false;
  if (c.tornInici && new Date(c.tornInici).getTime() > now.getTime()) return false;
  if (c.tornFi && new Date(c.tornFi).getTime() < now.getTime()) return false;
  return true;
}

/** Coordinadors de guàrdia d'un àmbit concret (principal primer). */
export function coordinadorsDe(ambit: Ambit, coordinacions: readonly CoordinacioActiva[], now: Date): CoordinacioActiva[] {
  return coordinacions
    .filter((c) => c.nivell === ambit.nivell && refAmbit(c) === refAmbit(ambit) && deGuardia(c, now))
    .sort((a, b) => Number(!!b.principal) - Number(!!a.principal));
}

/** Nivell més baix (COLEGI→…→NACIONAL) amb algun coordinador de guàrdia. NACIONAL si no n'hi ha cap. */
export function nivellInicial(u: Ubicacio, coordinacions: readonly CoordinacioActiva[], now: Date): DiaDNivellAmbit {
  for (const a of cadenaAmbits(u)) {
    if (a.nivell === "NACIONAL") return "NACIONAL";
    if (coordinadorsDe(a, coordinacions, now).length) return a.nivell;
  }
  return "NACIONAL";
}

/**
 * Següent nivell per escalar (salta els nivells sense coordinador). Null si ja és NACIONAL.
 * `senseCoordinador` indica que s'ha arribat a NACIONAL perquè no n'hi havia cap pel camí.
 */
export function seguentNivell(
  actual: DiaDNivellAmbit,
  u: Ubicacio,
  coordinacions: readonly CoordinacioActiva[],
  now: Date
): { nivell: DiaDNivellAmbit; senseCoordinador: boolean } | null {
  if (actual === "NACIONAL") return null;
  for (const a of cadenaAmbits(u)) {
    if (rangNivell(a.nivell) <= rangNivell(actual)) continue;
    if (a.nivell === "NACIONAL") {
      return { nivell: "NACIONAL", senseCoordinador: coordinadorsDe(a, coordinacions, now).length === 0 };
    }
    if (coordinadorsDe(a, coordinacions, now).length) return { nivell: a.nivell, senseCoordinador: false };
  }
  return { nivell: "NACIONAL", senseCoordinador: true };
}

/** Nivell inferior per "retornar" un element escalat (el nivell inicial de la ubicació). */
export function nivellRetorn(actual: DiaDNivellAmbit, u: Ubicacio, coordinacions: readonly CoordinacioActiva[], now: Date): DiaDNivellAmbit | null {
  const ini = nivellInicial(u, coordinacions, now);
  return rangNivell(ini) < rangNivell(actual) ? ini : null;
}

/** Cadena d'escalada visible: graons amb els coordinadors (personaIds) o buits. */
export function cadenaEscalada(u: Ubicacio, coordinacions: readonly CoordinacioActiva[], now: Date) {
  return cadenaAmbits(u).map((a) => ({ ambit: a, coordinadors: coordinadorsDe(a, coordinacions, now).map((c) => c.personaId) }));
}

export interface EstatSla {
  slaMinuts: number;
  esperaMinuts: number;
  /** Fracció consumida del SLA (≥1 = vençut) */
  fraccio: number;
  vencut: boolean;
  color: "VERD" | "AMBRE" | "VERMELL";
}

/** Estat del SLA de primera resposta (es congela quan hi ha resposta o l'element és tancat). */
export function estatSla(
  el: { prioritat: DiaDPrioritat; createdAt: Date | string; primeraRespostaAt?: Date | string | null; presaAt?: Date | string | null; estat: DiaDEstatTriatge },
  config: ConfigEscalat,
  now: Date
): EstatSla {
  const slaMinuts = config.sla[el.prioritat];
  const fi = el.primeraRespostaAt ?? el.presaAt ?? (estatObert(el.estat) ? null : now);
  const fins = fi ? new Date(fi) : now;
  const esperaMinuts = Math.max(0, (fins.getTime() - new Date(el.createdAt).getTime()) / 60000);
  const fraccio = esperaMinuts / slaMinuts;
  return { slaMinuts, esperaMinuts: Math.round(esperaMinuts * 10) / 10, fraccio, vencut: fraccio >= 1 && !fi, color: fraccio < 0.5 ? "VERD" : fraccio < 1 ? "AMBRE" : "VERMELL" };
}

/** Puntuació d'ordenació de la cua (més alta = abans): prioritat + temps d'espera respecte del SLA. */
export function puntuacioCua(
  el: { prioritat: DiaDPrioritat; createdAt: Date | string; primeraRespostaAt?: Date | string | null; presaAt?: Date | string | null; estat: DiaDEstatTriatge; escalats?: number },
  config: ConfigEscalat,
  now: Date
): number {
  if (!estatObert(el.estat)) return -1;
  const s = estatSla(el, config, now);
  const pendent = el.primeraRespostaAt || el.presaAt ? 0.5 : 1;
  return PES_PRIORITAT[el.prioritat] * 10 + Math.min(s.fraccio, 5) * 6 * pendent + (el.escalats ?? 0) * 2;
}

// ═══════════════════════════════════════════════════════════════════════════
// Assignacions: conflictes i elegibilitat
// ═══════════════════════════════════════════════════════════════════════════

export interface AssignacioRef {
  id: string;
  personaId: string;
  rol: DiaDRolPersona;
  mesaId?: string | null;
  colegiId?: string | null;
  municipiIne?: string | null;
  torn: DiaDTorn;
}

function tornsSolapen(a: DiaDTorn, b: DiaDTorn): boolean {
  if (a === "COMPLET" || b === "COMPLET") return true;
  return a === b;
}

export interface ConflicteAssignacio {
  tipus: "DUES_MESES_MATEIX_TORN" | "INTERVENTOR_I_APODERAT" | "MASSA_INTERVENTORS";
  personaId?: string;
  mesaId?: string;
  assignacioIds: string[];
  missatge: string;
}

/**
 * Detecta conflictes: una persona en dues meses al mateix torn; interventor i apoderat
 * alhora (art. 79.5); més de 2 interventors per mesa (art. 78.1).
 */
export function conflictesAssignacions(assignacions: readonly AssignacioRef[]): ConflicteAssignacio[] {
  const out: ConflicteAssignacio[] = [];
  const perPersona = new Map<string, AssignacioRef[]>();
  for (const a of assignacions) perPersona.set(a.personaId, [...(perPersona.get(a.personaId) ?? []), a]);
  for (const [personaId, llista] of Array.from(perPersona.entries())) {
    const meses = llista.filter((a) => a.mesaId);
    for (let i = 0; i < meses.length; i++) {
      for (let j = i + 1; j < meses.length; j++) {
        if (meses[i].mesaId !== meses[j].mesaId && tornsSolapen(meses[i].torn, meses[j].torn)) {
          out.push({ tipus: "DUES_MESES_MATEIX_TORN", personaId, assignacioIds: [meses[i].id, meses[j].id], missatge: "Persona assignada a dues meses al mateix torn" });
        }
      }
    }
    const interv = llista.some((a) => a.rol === "INTERVENTOR" || a.rol === "INTERVENTOR_SUPLENT");
    const apod = llista.some((a) => a.rol === "APODERAT");
    if (interv && apod) {
      out.push({ tipus: "INTERVENTOR_I_APODERAT", personaId, assignacioIds: llista.map((a) => a.id), missatge: "Un interventor no pot actuar com a apoderat en altres meses (art. 79.5)" });
    }
  }
  const perMesa = new Map<string, AssignacioRef[]>();
  for (const a of assignacions) if (a.mesaId && (a.rol === "INTERVENTOR" || a.rol === "INTERVENTOR_SUPLENT")) perMesa.set(a.mesaId, [...(perMesa.get(a.mesaId) ?? []), a]);
  for (const [mesaId, llista] of Array.from(perMesa.entries())) {
    const persones = new Set(llista.map((a) => a.personaId));
    if (persones.size > 2) out.push({ tipus: "MASSA_INTERVENTORS", mesaId, assignacioIds: llista.map((a) => a.id), missatge: "Màxim 2 interventors per mesa i candidatura (art. 78.1)" });
  }
  return out;
}

export interface Elegibilitat {
  potVotarALaMesa: boolean | null;
  avisos: string[];
}

/**
 * Elegibilitat del vot de l'interventor (art. 79.1): vota a la mesa si és de la seva
 * circumscripció; si no, ha de votar per correu (abans de T-10).
 */
export function elegibilitatInterventor(tipus: DiaDTipusEleccio, municipiCensPersona: string | null | undefined, mesaMunicipiIne: string): Elegibilitat {
  if (!municipiCensPersona) return { potVotarALaMesa: null, avisos: ["Falta el municipi d'inscripció al cens: no es pot comprovar si podrà votar a la mesa"] };
  let mateixa: boolean;
  if (tipus === "MUNICIPALS") mateixa = municipiCensPersona === mesaMunicipiIne;
  else if (tipus === "EUROPEES") mateixa = true;
  else mateixa = municipiCensPersona.slice(0, 2) === mesaMunicipiIne.slice(0, 2);
  return mateixa
    ? { potVotarALaMesa: true, avisos: [] }
    : { potVotarALaMesa: false, avisos: ["No pot votar a la mesa on està acreditat: ha de demanar el vot per correu abans de T‑10 (art. 79.1)"] };
}

// ═══════════════════════════════════════════════════════════════════════════
// Cobertura i alertes del war room
// ═══════════════════════════════════════════════════════════════════════════

export type EstatCobertura = "COBERTA" | "ASSIGNADA" | "ABSENT" | "SENSE_INTERVENTOR";

export interface MesaCobertura extends Ubicacio {
  id: string;
  electors?: number | null;
  prioritaria?: boolean;
}

export interface AssignacioCobertura {
  id: string;
  personaId: string;
  rol: DiaDRolPersona;
  mesaId?: string | null;
  colegiId?: string | null;
  torn: DiaDTorn;
}

export interface CheckinCobertura {
  assignacioId: string;
  tipus: "ARRIBADA" | "RELLEU" | "SORTIDA" | "ABSENT";
  at: Date | string;
}

/** Estat de cobertura de cada mesa segons assignacions i el darrer check-in. */
export function estatCoberturaMeses(
  meses: readonly MesaCobertura[],
  assignacions: readonly AssignacioCobertura[],
  checkins: readonly CheckinCobertura[]
): Map<string, { estat: EstatCobertura; interventors: number; presents: number; apoderatColegi: boolean; darrerCheckinAt: string | null }> {
  const darrer = new Map<string, CheckinCobertura>();
  for (const c of checkins) {
    const d = darrer.get(c.assignacioId);
    if (!d || new Date(c.at).getTime() >= new Date(d.at).getTime()) darrer.set(c.assignacioId, c);
  }
  const apoderatsColegi = new Set(assignacions.filter((a) => a.rol === "APODERAT" && a.colegiId).map((a) => a.colegiId!));
  const out = new Map<string, { estat: EstatCobertura; interventors: number; presents: number; apoderatColegi: boolean; darrerCheckinAt: string | null }>();
  for (const m of meses) {
    const as = assignacions.filter((a) => a.mesaId === m.id && a.rol !== "COORDINADOR");
    let presents = 0;
    let absents = 0;
    let darrerAt: string | null = null;
    for (const a of as) {
      const c = darrer.get(a.id);
      if (!c) continue;
      const at = new Date(c.at).toISOString();
      if (!darrerAt || at > darrerAt) darrerAt = at;
      if (c.tipus === "ARRIBADA" || c.tipus === "RELLEU") presents++;
      else if (c.tipus === "ABSENT") absents++;
    }
    const estat: EstatCobertura = !as.length ? "SENSE_INTERVENTOR" : presents > 0 ? "COBERTA" : absents === as.length ? "ABSENT" : "ASSIGNADA";
    out.set(m.id, { estat, interventors: as.length, presents, apoderatColegi: !!m.colegiId && apoderatsColegi.has(m.colegiId), darrerCheckinAt: darrerAt });
  }
  return out;
}

export interface AgregatCobertura {
  nivell: DiaDNivellAmbit;
  ref: string;
  meses: number;
  cobertes: number;
  assignades: number;
  senseInterventor: number;
  prioritariesSenseInterventor: number;
  percentatge: number;
}

/** Agrega la cobertura per nivell (municipi, comarca, vegueria o col·legi). */
export function agregaCobertura(
  meses: readonly MesaCobertura[],
  estats: ReturnType<typeof estatCoberturaMeses>,
  nivell: Exclude<DiaDNivellAmbit, "NACIONAL">
): AgregatCobertura[] {
  const clau = (m: MesaCobertura) =>
    nivell === "COLEGI" ? m.colegiId : nivell === "MUNICIPI" ? m.municipiIne : nivell === "COMARCA" ? m.comarcaCodi : m.vegueriaCodi;
  const map = new Map<string, AgregatCobertura>();
  for (const m of meses) {
    const ref = clau(m) ?? "—";
    const a = map.get(ref) ?? { nivell, ref, meses: 0, cobertes: 0, assignades: 0, senseInterventor: 0, prioritariesSenseInterventor: 0, percentatge: 0 };
    const e = estats.get(m.id)?.estat ?? "SENSE_INTERVENTOR";
    a.meses++;
    if (e === "COBERTA") a.cobertes++;
    if (e !== "SENSE_INTERVENTOR") a.assignades++;
    if (e === "SENSE_INTERVENTOR") {
      a.senseInterventor++;
      if (m.prioritaria) a.prioritariesSenseInterventor++;
    }
    map.set(ref, a);
  }
  return Array.from(map.values())
    .map((a) => ({ ...a, percentatge: a.meses ? Math.round((a.assignades / a.meses) * 1000) / 10 : 0 }))
    .sort((x, y) => x.percentatge - y.percentatge || y.meses - x.meses);
}

export interface ConfigAlertes {
  /** Hora local a partir de la qual una mesa assignada sense check-in és alerta */
  horaCheckin: string;
  /** Minuts després del tancament sense acta */
  minutsActaPendent: number;
  /** Votants per minut màxims físicament possibles en una mesa */
  maxVotantsMinut: number;
}

export const CONFIG_ALERTES_DEFECTE: ConfigAlertes = { horaCheckin: "08:15", minutsActaPendent: 90, maxVotantsMinut: 2 };

export function configAlertes(raw: unknown): ConfigAlertes {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<ConfigAlertes>;
  return {
    horaCheckin: typeof r.horaCheckin === "string" && /^\d{2}:\d{2}$/.test(r.horaCheckin) ? r.horaCheckin : CONFIG_ALERTES_DEFECTE.horaCheckin,
    minutsActaPendent: typeof r.minutsActaPendent === "number" && r.minutsActaPendent > 0 ? r.minutsActaPendent : CONFIG_ALERTES_DEFECTE.minutsActaPendent,
    maxVotantsMinut: typeof r.maxVotantsMinut === "number" && r.maxVotantsMinut > 0 ? r.maxVotantsMinut : CONFIG_ALERTES_DEFECTE.maxVotantsMinut,
  };
}

export type TipusAlerta =
  | "SENSE_CHECKIN"
  | "SENSE_INTERVENTOR_PRIORITARIA"
  | "ACTA_PENDENT"
  | "ACTA_DISCREPANT"
  | "PARALLEL_VS_PROVISIONAL"
  | "PARTICIPACIO_IMPOSSIBLE"
  | "PARTICIPACIO_SALT"
  | "ANOMALIA"
  | "INCIDENCIES_REPETIDES"
  | "ESCALAT_NACIONAL";

export interface AlertaWarRoom {
  /** Clau estable per reconèixer-la (DiaDAlertaAck) */
  clau: string;
  tipus: TipusAlerta;
  gravetat: DiaDGravetat;
  missatge: string;
  mesaId?: string | null;
  colegiId?: string | null;
  municipiIne?: string | null;
  regla?: string;
  valor?: number;
}

export interface EntradaAlertes {
  eleccio: { data: Date | string; horaTancament: string; tipus: DiaDTipusEleccio; horaObertura?: string | null };
  config: ConfigAlertes;
  now: Date;
  meses: readonly (MesaCobertura & { codi?: string })[];
  cobertura: ReturnType<typeof estatCoberturaMeses>;
  /** Meses amb acta rebuda (qualsevol estat) */
  mesesAmbActa: ReadonlySet<string>;
  actesDiscrepants: readonly { mesaId: string; actaId: string; motius: string[] }[];
  /** Diferències paral·lel/acta vs provisional per mesa */
  discrepanciesProvisional?: readonly { mesaId: string; candidaturaId: string; diferencia: number }[];
  /** Participació horària: mesaId → [{hora, votants}] */
  participacio?: ReadonlyMap<string, { hora: string; votants: number }[]>;
  /** Incidències obertes per col·legi (per detectar repeticions) */
  incidenciesPerColegi?: ReadonlyMap<string, number>;
  /** Resultats per mesa per a anomalies (quota pròpia, nuls, participació) */
  resultatsMesa?: readonly ResultatMesaAnomalia[];
  escalatsNacional?: readonly { id: string; kind: "INCIDENCIA" | "SOLLICITUD"; mesaId?: string | null }[];
}

/** Alertes del war room (tipus de la UI §3.6 + §5.4-5.5). Pura i determinista. */
export function alertesWarRoom(e: EntradaAlertes): AlertaWarRoom[] {
  const out: AlertaWarRoom[] = [];
  const diaD = dataLocal(e.now) === dataIso(e.eleccio.data);
  const mesa = new Map(e.meses.map((m) => [m.id, m]));
  const nom = (id: string) => mesa.get(id)?.codi ?? id;

  if (diaD && e.now.getTime() >= instantLocal(e.eleccio.data, e.config.horaCheckin).getTime()) {
    for (const m of e.meses) {
      const c = e.cobertura.get(m.id);
      if (c && (c.estat === "ASSIGNADA" || c.estat === "ABSENT")) {
        out.push({ clau: `SENSE_CHECKIN:${m.id}`, tipus: "SENSE_CHECKIN", gravetat: m.prioritaria ? "CRITICA" : "ALTA", missatge: `Mesa ${nom(m.id)}: interventor sense check-in a les ${e.config.horaCheckin} — activar suplent o apoderat (art. 79.4)`, mesaId: m.id, colegiId: m.colegiId, municipiIne: m.municipiIne });
      }
    }
  }
  for (const m of e.meses) {
    const c = e.cobertura.get(m.id);
    if (m.prioritaria && c?.estat === "SENSE_INTERVENTOR") {
      out.push({ clau: `SENSE_INTERVENTOR_PRIORITARIA:${m.id}`, tipus: "SENSE_INTERVENTOR_PRIORITARIA", gravetat: "ALTA", missatge: `Mesa prioritària ${nom(m.id)} sense interventor`, mesaId: m.id, colegiId: m.colegiId, municipiIne: m.municipiIne });
    }
  }
  const limitActa = instantLocal(e.eleccio.data, e.eleccio.horaTancament).getTime() + e.config.minutsActaPendent * 60_000;
  if (e.now.getTime() >= limitActa) {
    for (const m of e.meses) {
      const c = e.cobertura.get(m.id);
      if (!e.mesesAmbActa.has(m.id) && c && c.estat !== "SENSE_INTERVENTOR") {
        out.push({ clau: `ACTA_PENDENT:${m.id}`, tipus: "ACTA_PENDENT", gravetat: "ALTA", missatge: `Mesa ${nom(m.id)}: acta pendent ${e.config.minutsActaPendent} min després del tancament`, mesaId: m.id, colegiId: m.colegiId, municipiIne: m.municipiIne });
      }
    }
  }
  for (const a of e.actesDiscrepants) {
    const m = mesa.get(a.mesaId);
    out.push({ clau: `ACTA_DISCREPANT:${a.actaId}`, tipus: "ACTA_DISCREPANT", gravetat: "CRITICA", missatge: `Mesa ${nom(a.mesaId)}: acta amb discrepàncies (${a.motius.slice(0, 3).join(", ")})`, mesaId: a.mesaId, colegiId: m?.colegiId, municipiIne: m?.municipiIne });
  }
  const perMesaProv = new Map<string, number>();
  for (const d of e.discrepanciesProvisional ?? []) perMesaProv.set(d.mesaId, (perMesaProv.get(d.mesaId) ?? 0) + Math.abs(d.diferencia));
  for (const [mesaId, total] of Array.from(perMesaProv.entries())) {
    const m = mesa.get(mesaId);
    out.push({ clau: `PARALLEL_VS_PROVISIONAL:${mesaId}`, tipus: "PARALLEL_VS_PROVISIONAL", gravetat: "CRITICA", missatge: `Mesa ${nom(mesaId)}: recompte propi ≠ provisional (${total} vots de diferència)`, mesaId, colegiId: m?.colegiId, municipiIne: m?.municipiIne, regla: "C-06", valor: total });
  }
  for (const [mesaId, punts] of Array.from(e.participacio?.entries() ?? [])) {
    const m = mesa.get(mesaId);
    for (const p of punts) {
      if (m?.electors && p.votants > m.electors) {
        out.push({ clau: `PARTICIPACIO_IMPOSSIBLE:${mesaId}:${p.hora}`, tipus: "PARTICIPACIO_IMPOSSIBLE", gravetat: "CRITICA", missatge: `Mesa ${nom(mesaId)}: participació >100% a les ${p.hora}`, mesaId, colegiId: m.colegiId, municipiIne: m.municipiIne, valor: p.votants });
      }
    }
    for (const s of saltsImpossibles(punts, e.config.maxVotantsMinut, e.eleccio)) {
      out.push({ clau: `PARTICIPACIO_SALT:${mesaId}:${s.hora}`, tipus: "PARTICIPACIO_SALT", gravetat: "ALTA", missatge: `Mesa ${nom(mesaId)}: salt de participació impossible fins a les ${s.hora} (${s.perMinut.toFixed(1)} votants/min)`, mesaId, colegiId: m?.colegiId, municipiIne: m?.municipiIne, valor: s.perMinut });
    }
  }
  for (const [colegiId, n] of Array.from(e.incidenciesPerColegi?.entries() ?? [])) {
    if (n >= 3) out.push({ clau: `INCIDENCIES_REPETIDES:${colegiId}`, tipus: "INCIDENCIES_REPETIDES", gravetat: "ALTA", missatge: `${n} incidències obertes al mateix col·legi`, colegiId });
  }
  for (const a of e.resultatsMesa?.length ? anomaliesEstadistiques(e.resultatsMesa) : []) {
    const m = mesa.get(a.mesaId);
    out.push({ clau: `ANOMALIA:${a.regla}:${a.mesaId}`, tipus: "ANOMALIA", gravetat: a.regla === "A-10" ? "ALTA" : "MITJANA", missatge: `Mesa ${nom(a.mesaId)}: ${a.missatge} (no és prova d'irregularitat; prioritza la revisió)`, mesaId: a.mesaId, colegiId: m?.colegiId, municipiIne: m?.municipiIne, regla: a.regla, valor: a.valor });
  }
  for (const x of e.escalatsNacional ?? []) {
    out.push({ clau: `ESCALAT_NACIONAL:${x.kind}:${x.id}`, tipus: "ESCALAT_NACIONAL", gravetat: "CRITICA", missatge: `${x.kind === "INCIDENCIA" ? "Incidència" : "Sol·licitud"} escalada a nivell nacional sense resposta`, mesaId: x.mesaId });
  }
  const pes: Record<DiaDGravetat, number> = { CRITICA: 0, ALTA: 1, MITJANA: 2, BAIXA: 3 };
  return out.sort((a, b) => pes[a.gravetat] - pes[b.gravetat]);
}

/** Salts de participació que superen el límit físic (votants/minut) entre dues hores de control. */
export function saltsImpossibles(
  punts: readonly { hora: string; votants: number }[],
  maxPerMinut: number,
  eleccio: { data: Date | string; horaObertura?: string | null }
): { hora: string; perMinut: number }[] {
  const ordenats = [...punts].sort((a, b) => a.hora.localeCompare(b.hora));
  const out: { hora: string; perMinut: number }[] = [];
  // Els votants es compten des de l'obertura configurada de l'elecció (no sempre les 9:00)
  let prevHora = eleccio.horaObertura && /^\d{2}:\d{2}$/.test(eleccio.horaObertura) ? eleccio.horaObertura : "09:00";
  let prevVots = 0;
  for (const p of ordenats) {
    const minuts = (instantLocal(eleccio.data, p.hora).getTime() - instantLocal(eleccio.data, prevHora).getTime()) / 60000;
    if (minuts > 0) {
      const perMinut = (p.votants - prevVots) / minuts;
      if (perMinut > maxPerMinut) out.push({ hora: p.hora, perMinut });
    }
    prevHora = p.hora;
    prevVots = p.votants;
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// Estadística robusta i anomalies (§5.4)
// ═══════════════════════════════════════════════════════════════════════════

export function mediana(xs: readonly number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Desviació absoluta mediana (sense escalar). */
export function mad(xs: readonly number[]): number {
  const m = mediana(xs);
  return mediana(xs.map((x) => Math.abs(x - m)));
}

/** z-score robust: 0.6745·(x − mediana)/MAD. */
export function zRobust(x: number, xs: readonly number[]): number {
  const d = mad(xs);
  if (!d) return 0;
  return (0.6745 * (x - mediana(xs))) / d;
}

/** Percentil (0-100) per interpolació lineal. */
export function percentil(xs: readonly number[], p: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const idx = (p / 100) * (s.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return s[lo] + (s[hi] - s[lo]) * (idx - lo);
}

/** Valor p aproximat de χ² (Wilson–Hilferty) amb `df` graus de llibertat. */
export function pValorChi2(chi2: number, df: number): number {
  if (chi2 <= 0) return 1;
  const z = (Math.pow(chi2 / df, 1 / 3) - (1 - 2 / (9 * df))) / Math.sqrt(2 / (9 * df));
  return 1 - normalCdf(z);
}

export function normalCdf(z: number): number {
  // Abramowitz-Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** Test χ² de l'últim dígit (uniforme 0-9) sobre una llista de recomptes. */
export function testUltimDigit(valors: readonly number[]): { chi2: number; p: number; n: number } {
  const freq = new Array(10).fill(0);
  const vals = valors.filter((v) => Number.isInteger(v) && v >= 10);
  for (const v of vals) freq[v % 10]++;
  const esperat = vals.length / 10;
  const chi2 = esperat ? freq.reduce((a, f) => a + (f - esperat) ** 2 / esperat, 0) : 0;
  return { chi2, p: pValorChi2(chi2, 9), n: vals.length };
}

export interface ResultatMesaAnomalia {
  mesaId: string;
  colegiId?: string | null;
  municipiIne: string;
  electors?: number | null;
  votants: number;
  nuls: number;
  blanc: number;
  votsPropia: number;
  /** Vots de la candidatura guanyadora a la mesa */
  votsGuanyador?: number;
  /** Participació/quota de l'elecció anterior (opcional) */
  participacioAnterior?: number | null;
  quotaPropiaAnterior?: number | null;
  /** Participació horària (votants a cada hora) */
  horari?: { hora: string; votants: number }[];
  /** Hi ha discrepància C-02/C-04 a l'acta */
  discrepancia?: boolean;
}

export interface Anomalia {
  regla: string;
  mesaId: string;
  missatge: string;
  valor: number;
}

/**
 * Anomalies estadístiques (§5.4). Només prioritzen revisió; mai són prova d'irregularitat
 * ni s'han de comunicar públicament com a "frau" (N-07).
 */
export function anomaliesEstadistiques(rs: readonly ResultatMesaAnomalia[]): Anomalia[] {
  const out: Anomalia[] = [];
  const valids = (r: ResultatMesaAnomalia) => Math.max(0, r.votants - r.nuls);
  const quota = (r: ResultatMesaAnomalia) => (valids(r) ? r.votsPropia / valids(r) : 0);
  const taxaNuls = (r: ResultatMesaAnomalia) => (r.votants ? r.nuls / r.votants : 0);
  const part = (r: ResultatMesaAnomalia) => (r.electors ? r.votants / r.electors : null);

  const perMunicipi = agrupa(rs, (r) => r.municipiIne);
  const perColegi = agrupa(rs.filter((r) => r.colegiId), (r) => r.colegiId!);

  // A-01: canvi de participació vs històric (z robust dins el municipi)
  for (const grup of Array.from(perMunicipi.values())) {
    const amb = grup.filter((r) => r.participacioAnterior != null && part(r) != null);
    if (amb.length >= 5) {
      const canvis = amb.map((r) => part(r)! - r.participacioAnterior!);
      amb.forEach((r, i) => {
        const z = zRobust(canvis[i], canvis);
        if (Math.abs(z) > 3.5) out.push({ regla: "A-01", mesaId: r.mesaId, missatge: "Canvi de participació atípic respecte de l'elecció anterior", valor: z });
      });
    }
    // A-02: swing de la quota pròpia
    const ambQ = grup.filter((r) => r.quotaPropiaAnterior != null);
    if (ambQ.length >= 5) {
      const sw = ambQ.map((r) => quota(r) - r.quotaPropiaAnterior!);
      ambQ.forEach((r, i) => {
        const z = zRobust(sw[i], sw);
        if (Math.abs(z) > 3) out.push({ regla: "A-02", mesaId: r.mesaId, missatge: "Swing atípic respecte de les meses del municipi", valor: z });
      });
    }
    // A-06: últim dígit (≥30 meses)
    if (grup.length >= 30) {
      const t = testUltimDigit(grup.flatMap((r) => [r.votants, r.votsPropia, r.nuls, r.blanc]));
      if (t.p < 0.01) for (const r of grup) out.push({ regla: "A-06", mesaId: r.mesaId, missatge: "Excés de xifres rodones al municipi (test de l'últim dígit; baixa potència)", valor: t.p });
    }
  }
  // A-03 i A-04: quota pròpia i taxa de nuls vs el mateix col·legi (> 3 MAD)
  for (const grup of Array.from(perColegi.values())) {
    if (grup.length < 3) continue;
    const qs = grup.map(quota);
    const ns = grup.map(taxaNuls);
    const madQ = mad(qs);
    const madN = mad(ns);
    const medQ = mediana(qs);
    const medN = mediana(ns);
    grup.forEach((r, i) => {
      if (madQ > 0 && Math.abs(qs[i] - medQ) > 3 * madQ) out.push({ regla: "A-03", mesaId: r.mesaId, missatge: "Quota pròpia molt diferent de la resta de meses del col·legi", valor: qs[i] });
      if (madN > 0 && ns[i] - medN > 3 * madN) out.push({ regla: "A-04", mesaId: r.mesaId, missatge: "Taxa de nuls molt superior a la resta de meses del col·legi", valor: ns[i] });
    });
  }
  // A-05: empremta participació × quota del guanyador (percentil 99)
  const amb = rs.filter((r) => part(r) != null && r.votsGuanyador != null && valids(r) > 0);
  if (amb.length >= 50) {
    const ps = amb.map((r) => part(r)!);
    const gs = amb.map((r) => r.votsGuanyador! / valids(r));
    const p99p = percentil(ps, 99);
    const p99g = percentil(gs, 99);
    amb.forEach((r, i) => {
      if (ps[i] >= p99p && gs[i] >= p99g) out.push({ regla: "A-05", mesaId: r.mesaId, missatge: "Participació i quota del guanyador alhora extremes (empremta)", valor: ps[i] });
    });
  }
  // A-09: increment final de participació (18h→20h) desproporcionat (> p99)
  const increments = rs
    .map((r) => {
      const h = r.horari ?? [];
      const h18 = h.find((x) => x.hora === "18:00");
      return h18 && r.votants ? { r, inc: (r.votants - h18.votants) / r.votants } : null;
    })
    .filter((x): x is { r: ResultatMesaAnomalia; inc: number } => !!x);
  if (increments.length >= 20) {
    const p99 = percentil(increments.map((x) => x.inc), 99);
    for (const x of increments) if (x.inc > p99) out.push({ regla: "A-09", mesaId: x.r.mesaId, missatge: "Increment de participació entre les 18:00 i el tancament desproporcionat", valor: x.inc });
  }
  // A-10: discrepàncies agrupades al mateix local
  for (const grup of Array.from(perColegi.values())) {
    const disc = grup.filter((r) => r.discrepancia);
    if (disc.length >= 2) for (const r of disc) out.push({ regla: "A-10", mesaId: r.mesaId, missatge: `${disc.length} meses amb discrepàncies al mateix local (patró sistemàtic?)`, valor: disc.length });
  }
  return out;
}

function agrupa<T>(xs: readonly T[], k: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const key = k(x);
    m.set(key, [...(m.get(key) ?? []), x]);
  }
  return m;
}

// ═══════════════════════════════════════════════════════════════════════════
// Checklists: progrés
// ═══════════════════════════════════════════════════════════════════════════

export function progresFase(
  items: readonly { id: string; critic: boolean }[],
  respostes: ReadonlyMap<string, "SI" | "NO" | "NA">
): { total: number; fets: number; percentatge: number; critics: number; criticsPendents: number; criticsNo: number } {
  const fets = items.filter((i) => respostes.has(i.id)).length;
  const critics = items.filter((i) => i.critic);
  return {
    total: items.length,
    fets,
    percentatge: items.length ? Math.round((fets / items.length) * 100) : 0,
    critics: critics.length,
    criticsPendents: critics.filter((i) => !respostes.has(i.id)).length,
    criticsNo: critics.filter((i) => respostes.get(i.id) === "NO").length,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Missatge curt (pla C: SMS/WhatsApp)
// ═══════════════════════════════════════════════════════════════════════════

export interface MissatgeCurt {
  mesa: CodiMesa | null;
  /** Codi curt que no s'ha pogut normalitzar (p. ex. "3B") */
  mesaText: string | null;
  electors?: number;
  votants?: number;
  nuls?: number;
  blanc?: number;
  valids?: number;
  candidatures: { sigles: string; vots: number }[];
  errors: string[];
}

const CLAUS_RESERVADES: Record<string, keyof Pick<MissatgeCurt, "electors" | "votants" | "nuls" | "blanc" | "valids">> = {
  V: "votants",
  VOT: "votants",
  N: "nuls",
  NUL: "nuls",
  B: "blanc",
  BL: "blanc",
  E: "electors",
  C: "electors",
  CENS: "electors",
  VAL: "valids",
};

/**
 * Interpreta un missatge curt de resultats:
 *   "M 08-019-01-001-A V:312 N:3 B:4 AC:57 PSC:120"
 *   "ACTA 0801901001A C612 V431 AC74 ERC 33"
 * Les claus V/N/B/E(C)/VAL són reservades; la resta són sigles de candidatura.
 */
export function parseMissatgeCurt(text: string): MissatgeCurt {
  const r: MissatgeCurt = { mesa: null, mesaText: null, candidatures: [], errors: [] };
  const net = text.replace(/[\n;,]+/g, " ").trim();
  const tokens = net.split(/\s+/).filter(Boolean);
  if (tokens.length && /^(M|ACTA|R|MESA)$/i.test(tokens[0])) tokens.shift();
  // Codi de mesa: primer token(s) que formin un codi vàlid
  for (let n = 5; n >= 1 && !r.mesa; n--) {
    if (tokens.length >= n) {
      const cand = normalitzaCodiMesa(tokens.slice(0, n).join(" "));
      if (cand) {
        r.mesa = cand;
        tokens.splice(0, n);
      }
    }
  }
  // Codi curt ("3B"): es resol al servidor amb el context de l'interventor
  if (!r.mesa && tokens.length && /^\d{1,3}[A-Z]$/i.test(tokens[0])) r.mesaText = tokens.shift()!.toUpperCase();
  if (!r.mesa && !r.mesaText) r.errors.push("No s'ha reconegut el codi de mesa");
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    let clau: string | null = null;
    let valor: number | null = null;
    let m = t.match(/^([A-Za-zÀ-ÿ·.'-]+)[:=](\d+)$/);
    if (m) {
      clau = m[1];
      valor = Number(m[2]);
    } else if ((m = t.match(/^([A-Za-zÀ-ÿ·.'-]+)(\d+)$/))) {
      clau = m[1];
      valor = Number(m[2]);
    } else if (/^[A-Za-zÀ-ÿ·.'-]+:?$/.test(t) && i + 1 < tokens.length && /^\d+$/.test(tokens[i + 1])) {
      clau = t.replace(/:$/, "");
      valor = Number(tokens[++i]);
    } else {
      r.errors.push(`No s'entén «${t}»`);
      continue;
    }
    const key = CLAUS_RESERVADES[clau.toUpperCase()];
    if (key) {
      if (r[key] != null) r.errors.push(`Clau repetida: ${clau}`);
      r[key] = valor;
    } else {
      r.candidatures.push({ sigles: clau, vots: valor });
    }
  }
  if (r.votants == null) r.errors.push("Falten els votants (V)");
  return r;
}

// ═══════════════════════════════════════════════════════════════════════════
// Repartiment d'escons: D'Hondt (LOREG 163) amb llindar (180) i regidors (179)
// ═══════════════════════════════════════════════════════════════════════════

/** Nombre de regidors segons la població (LOREG 179.1). */
export function regidorsPerPoblacio(poblacio: number): number {
  if (poblacio <= 100) return 3;
  if (poblacio <= 250) return 5;
  if (poblacio <= 1000) return 7;
  if (poblacio <= 2000) return 9;
  if (poblacio <= 5000) return 11;
  if (poblacio <= 10000) return 13;
  if (poblacio <= 20000) return 17;
  if (poblacio <= 50000) return 21;
  if (poblacio <= 100000) return 25;
  const extra = Math.ceil((poblacio - 100000) / 100000);
  const n = 25 + extra;
  return n % 2 === 0 ? n + 1 : n;
}

/** Escons per circumscripció (Parlament de Catalunya i Congrés, per província). */
export const ESCONS_PARLAMENT: Record<string, number> = { "08": 85, "17": 17, "25": 15, "43": 18 };
export const ESCONS_CONGRES: Record<string, number> = { "08": 32, "17": 6, "25": 4, "43": 6 };

export interface EntradaDHondt {
  id: string;
  vots: number;
}

export interface ResultatDHondt {
  escons: Record<string, number>;
  /** Candidatures que superen el llindar */
  admeses: string[];
  llindarVots: number;
  /** Quocient de l'últim escó atribuït */
  quocientUltim: number | null;
  /** Candidatura que obté l'últim escó */
  ultimEsco: string | null;
  /** Primer quocient que es queda fora */
  quocientSeguent: number | null;
  seguentEsco: string | null;
  /** Vots que necessita cada candidatura per guanyar un escó més / els que pot perdre sense perdre'n cap */
  marges: Record<string, { perGuanyar: number | null; perPerdre: number | null; perLlindar: number | null }>;
}

/**
 * D'Hondt amb llindar sobre vots vàlids (inclou blancs). Empats: més vots totals primer
 * (art. 163.1.d resol per sorteig; aquí es desempata per vots i id per ser determinista).
 */
export function repartimentDHondt(
  candidatures: readonly EntradaDHondt[],
  escons: number,
  opts: { blanc?: number; llindarPct?: number } = {}
): ResultatDHondt {
  const valids = candidatures.reduce((a, c) => a + c.vots, 0) + (opts.blanc ?? 0);
  const llindarVots = ((opts.llindarPct ?? 0) / 100) * valids;
  const admeses = candidatures.filter((c) => c.vots > 0 && c.vots >= llindarVots).map((c) => c.id);
  const votsDe = new Map(candidatures.map((c) => [c.id, c.vots]));
  const quocients: { id: string; q: number; vots: number }[] = [];
  for (const id of admeses) for (let d = 1; d <= escons; d++) quocients.push({ id, q: votsDe.get(id)! / d, vots: votsDe.get(id)! });
  quocients.sort((a, b) => b.q - a.q || b.vots - a.vots || a.id.localeCompare(b.id));
  const guanyadors = quocients.slice(0, escons);
  const resultat: Record<string, number> = Object.fromEntries(candidatures.map((c) => [c.id, 0]));
  for (const g of guanyadors) resultat[g.id]++;
  const ultim = guanyadors[guanyadors.length - 1] ?? null;
  const seguent = quocients[escons] ?? null;
  const marges: ResultatDHondt["marges"] = {};
  for (const c of candidatures) {
    const s = resultat[c.id];
    const perLlindar = c.vots >= llindarVots ? null : Math.max(0, Math.ceil(llindarVots - c.vots + 1e-9));
    let perGuanyar: number | null = null;
    if (ultim) {
      // (v + x)/(s + 1) > quocient de l'últim escó que no és d'aquesta candidatura
      const rival = guanyadors.slice().reverse().find((g) => g.id !== c.id);
      if (rival) perGuanyar = Math.max(0, Math.floor(rival.q * (s + 1)) - c.vots + 1);
      if (perLlindar != null) perGuanyar = Math.max(perGuanyar ?? 0, perLlindar);
    }
    let perPerdre: number | null = null;
    if (s > 0 && seguent) {
      const rivalSeg = quocients.slice(escons).find((q) => q.id !== c.id);
      if (rivalSeg) perPerdre = Math.max(0, c.vots - Math.ceil(rivalSeg.q * s) + 1);
      // També es perden tots si es cau per sota del llindar (aproximació: llindar fix)
      if (llindarVots > 0) perPerdre = Math.min(perPerdre ?? Infinity, Math.max(0, Math.floor(c.vots - llindarVots) + 1));
    }
    marges[c.id] = { perGuanyar, perPerdre: perPerdre === Infinity ? null : perPerdre, perLlindar };
  }
  return {
    escons: resultat,
    admeses,
    llindarVots,
    quocientUltim: ultim?.q ?? null,
    ultimEsco: ultim?.id ?? null,
    quocientSeguent: seguent?.q ?? null,
    seguentEsco: seguent?.id ?? null,
    marges,
  };
}

/** Escons i llindar d'una circumscripció segons el tipus d'elecció. Null si no es pot simular. */
export function parametresRepartiment(
  tipus: DiaDTipusEleccio,
  circ: { municipiIne?: string; provincia?: string; poblacio?: number | null; regidors?: number | null }
): { escons: number; llindarPct: number } | null {
  if (tipus === "MUNICIPALS") {
    // ≤250 habitants: llistes obertes (art. 184): els escons van als candidats més votats, no hi ha D'Hondt
    if (circ.poblacio != null && marquesMaximes(tipus, circ.poblacio) != null) return null;
    const escons = circ.regidors ?? (circ.poblacio ? regidorsPerPoblacio(circ.poblacio) : null);
    return escons ? { escons, llindarPct: 5 } : null;
  }
  if (tipus === "PARLAMENT" && circ.provincia && ESCONS_PARLAMENT[circ.provincia]) return { escons: ESCONS_PARLAMENT[circ.provincia], llindarPct: 3 };
  if (tipus === "GENERALS" && circ.provincia && ESCONS_CONGRES[circ.provincia]) return { escons: ESCONS_CONGRES[circ.provincia], llindarPct: 3 };
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Mostra PVT / recompte ràpid (P1)
// ═══════════════════════════════════════════════════════════════════════════

/** Generador pseudoaleatori determinista (mulberry32) per a mostres reproduïbles. */
export function rngSembrat(sembra: number): () => number {
  let a = sembra >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Selecció aleatòria estratificada proporcional (p. ex. estrat = comarca × mida de municipi). */
export function seleccionaMostra<T extends { id: string }>(meses: readonly T[], n: number, estrat: (m: T) => string, sembra = 2027): T[] {
  const rng = rngSembrat(sembra);
  const grups = agrupa(meses, estrat);
  const total = meses.length;
  if (!total || n <= 0) return [];
  const out: T[] = [];
  for (const g of Array.from(grups.values())) {
    const k = Math.max(1, Math.round((g.length / total) * n));
    const barrejat = [...g].sort((a, b) => a.id.localeCompare(b.id));
    for (let i = barrejat.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [barrejat[i], barrejat[j]] = [barrejat[j], barrejat[i]];
    }
    out.push(...barrejat.slice(0, Math.min(k, g.length)));
  }
  return out;
}

/** Quantil 0,975 de la t de Student amb `df` graus de llibertat (taula fins a 30; Cornish-Fisher a partir d'aquí). */
export function quantilT975(df: number): number {
  const TAULA = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
  if (df < 1) return Infinity;
  if (df <= 30) return TAULA[Math.floor(df) - 1];
  const z = 1.959964;
  return z + (z ** 3 + z) / (4 * df) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df * df);
}

/** Mida mínima de mostra perquè la projecció es consideri fiable (metodologia PVT: ≥30 meses). */
export const MIDA_MINIMA_PVT = 30;

/**
 * Projecció de quota (estimador de raó) amb interval de confiança del 95%.
 * Error estàndard de l'estimador de raó amb correcció per població finita (`totalMeses`, N):
 *   SE = √((1 − n/N) · s²ₑ / n) / x̄,  s²ₑ = Σ(yᵢ − r·xᵢ)² / (n − 1)
 * i quantil de la t de Student amb n − 1 graus de llibertat (amb poques meses, 1,96 subestima
 * l'interval). `fiable` és fals per sota de MIDA_MINIMA_PVT meses: amb mostres petites la
 * variància entre meses està mal estimada i l'interval és només orientatiu.
 */
export function projeccioMostra(
  mostra: readonly { valids: number; vots: number }[],
  opts: { totalMeses?: number | null } = {}
): { quota: number; ic95: [number, number]; n: number; fiable: boolean } | null {
  const n = mostra.length;
  const totalValids = mostra.reduce((a, m) => a + m.valids, 0);
  if (n < 2 || !totalValids) return null;
  const r = mostra.reduce((a, m) => a + m.vots, 0) / totalValids;
  const mitjanaValids = totalValids / n;
  const s2 = mostra.reduce((a, m) => a + (m.vots - r * m.valids) ** 2, 0) / (n - 1);
  const N = opts.totalMeses && opts.totalMeses >= n ? opts.totalMeses : null;
  const fpc = N ? 1 - n / N : 1;
  const se = Math.sqrt((fpc * s2) / n) / mitjanaValids;
  const marge = quantilT975(n - 1) * se;
  return { quota: r, ic95: [Math.max(0, r - marge), Math.min(1, r + marge)], n, fiable: n >= MIDA_MINIMA_PVT };
}

// ═══════════════════════════════════════════════════════════════════════════
// Assignació (clau) i validacions d'acta
// ═══════════════════════════════════════════════════════════════════════════

/** Clau d'assignació: personaId o "u:<userId>" per a usuaris de Clio sense fitxa. */
export function clauAssignacio(actor: { personaId?: string | null; userId?: string | null }): string | null {
  if (actor.personaId) return actor.personaId;
  if (actor.userId) return `u:${actor.userId}`;
  return null;
}

export interface ValidacioActa {
  perUserId?: string | null;
  perPersonaId?: string | null;
  at: string;
  /** Empremta de les xifres validades (empremtaValorsActa) */
  empremta?: string | null;
}

/** Empremta canònica de les xifres d'una acta (per saber si dues validacions són de les mateixes xifres). */
export function empremtaValorsActa(v: { electors?: number | null; certificacions?: number | null; votants: number | null; nuls: number | null; blanc: number | null; linies: readonly { candidaturaId?: string | null; vots: number | null }[] }): string {
  const linies = [...v.linies].map((l) => `${l.candidaturaId ?? "?"}=${l.vots ?? ""}`).sort();
  return [v.electors ?? "", v.certificacions ?? "", v.votants ?? "", v.nuls ?? "", v.blanc ?? "", ...linies].join("|");
}

/**
 * Afegeix una validació humana si és d'una persona diferent (doble validació independent).
 * La segona validació ha de ser de les MATEIXES xifres: si les xifres han canviat, les
 * validacions anteriors (d'unes altres xifres) es descarten i el comptador torna a començar.
 */
export function afegeixValidacio(previes: readonly ValidacioActa[], nova: ValidacioActa): { validacions: ValidacioActa[]; repetida: boolean; descartades: number } {
  const vigents = nova.empremta ? previes.filter((v) => !v.empremta || v.empremta === nova.empremta) : [...previes];
  const descartades = previes.length - vigents.length;
  const mateix = vigents.some(
    (v) => (nova.perUserId && v.perUserId === nova.perUserId) || (nova.perPersonaId && v.perPersonaId === nova.perPersonaId)
  );
  return mateix ? { validacions: vigents, repetida: true, descartades } : { validacions: [...vigents, nova], repetida: false, descartades };
}
