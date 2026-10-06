/**
 * Lògica pura per mostrar el COS d'una iniciativa (què es pregunta, què es
 * proposa, què se sol·licita i la resposta del Govern) a partir del text
 * extret dels PDF del BOPC (ParlamentDocument.textPagines) o, si encara no
 * n'hi ha, del títol del SIAP.
 *
 * Sense dependències de React ni de Prisma: es pot provar amb vitest i es pot
 * reutilitzar al servidor per calcular extractes.
 */

import { TEXT_PREDEFINIT_SIAP, titolSensePrefix } from "./parlament-iniciatives-core";

// ─── Tipus ───────────────────────────────────────────────────────────────────

/** Tipus de contingut segons la tipologia (decideix l'etiqueta i l'estil). */
export type ClauContingut = "PREGUNTA" | "PROPOSTA" | "INTERPELLACIO" | "SOLLICITUD" | "COMPAREIXENCA" | "LLEI" | "ALTRE";

export interface PuntCos {
  /** «1», «a», «–» (null si no en té) */
  marca: string | null;
  text: string;
}

/** Secció d'una iniciativa dins d'un BOPC, ja analitzada. */
export interface CosAnalitzat {
  titol: string | null;
  numTram: string | null;
  /** «Jordi Munell i Garcia, del GP Junts» */
  proponent: string | null;
  /** «Reg. 106901 / Admissió a tràmit: Mesa del Parlament, 29.09.2026» */
  registre: string | null;
  esResposta: boolean;
  /** Fórmula reglamentària («…d'acord amb l'article 166… presenta…:») */
  introduccio: string | null;
  /** «El Parlament de Catalunya insta el Govern a:» */
  encapcalament: string | null;
  /** Paràgrafs de text lliure */
  paragrafs: string[];
  /** Preguntes, punts d'acord o documents sol·licitats */
  punts: PuntCos[];
  signatura: { lloc: string | null; data: string | null; signants: string[] } | null;
}

/** Text d'una publicació que el servidor associa a la iniciativa. */
export interface TextFont {
  /** TEXT_PRESENTAT | RESPOSTA_GOVERN | TEXT_APROVAT | ALTRE */
  tipus: string;
  /** Text en brut (pàgines del BOPC on surt la iniciativa) */
  text: string;
  /** «BOPC 595» */
  publicacio?: string | null;
  /** URL del PDF (amb o sense #page) */
  url?: string | null;
  pagina?: number | null;
  data?: string | null;
}

export type TipusBloc = "pregunta" | "proposta" | "objecte" | "sollicitud" | "resposta" | "text";

/** Bloc etiquetat a punt de pintar («Què es pregunta», «Resposta del Govern»…). */
export interface BlocCos {
  clau: string;
  tipus: TipusBloc;
  etiqueta: string;
  encapcalament: string | null;
  paragrafs: string[];
  punts: PuntCos[];
  /** Línia de metadades («Jordi Munell i Garcia, del GP Junts») */
  meta: string | null;
  signatura: CosAnalitzat["signatura"];
  font: { label: string; href: string | null } | null;
  /** Deduït del títol (no hi ha text del BOPC) */
  derivat: boolean;
}

// ─── Tipologia → etiquetes ─────────────────────────────────────────────────────

const PREFIX_CLAU: Array<[RegExp, ClauContingut]> = [
  [/^3(1[0-7]|2[23])$/, "PREGUNTA"],
  [/^(250|252|290|302|390)$/, "PROPOSTA"],
  [/^300$/, "INTERPELLACIO"],
  [/^(320|354|356|361)$/, "SOLLICITUD"],
  [/^(350|352|353|355|357|359|365)$/, "COMPAREIXENCA"],
  [/^(200|202|203|270)$/, "LLEI"],
];

/** Codi de tipologia («314») a partir d'un codi o d'un número d'expedient. */
export function codiTipologia(valor: string | null | undefined): string | null {
  return (valor ?? "").trim().match(/^(\d{3})/)?.[1] ?? null;
}

export function clauContingut(tipologia: string | null | undefined): ClauContingut {
  const c = codiTipologia(tipologia);
  if (!c) return "ALTRE";
  return PREFIX_CLAU.find(([re]) => re.test(c))?.[1] ?? "ALTRE";
}

export const ETIQUETES_CONTINGUT: Record<ClauContingut, { etiqueta: string; tipus: TipusBloc }> = {
  PREGUNTA: { etiqueta: "Què es pregunta", tipus: "pregunta" },
  PROPOSTA: { etiqueta: "Què es proposa", tipus: "proposta" },
  INTERPELLACIO: { etiqueta: "Objecte de la interpel·lació", tipus: "objecte" },
  SOLLICITUD: { etiqueta: "Què se sol·licita", tipus: "sollicitud" },
  COMPAREIXENCA: { etiqueta: "Objecte de la compareixença", tipus: "objecte" },
  LLEI: { etiqueta: "Objecte de la iniciativa", tipus: "objecte" },
  ALTRE: { etiqueta: "Contingut", tipus: "text" },
};

/** Etiqueta curta de la tipologia a partir del text predefinit del SIAP («Pregunta al Govern»). */
export function etiquetaTipus(tipologia: string | null | undefined): string | null {
  const c = codiTipologia(tipologia);
  const pred = c ? TEXT_PREDEFINIT_SIAP[c] : null;
  if (!pred) return null;
  return pred.replace(/\s+(sobre|relatiu a|amb relació a|de|davant)$/i, "").replace(/\s*XXX.*$/, "").trim() || null;
}

/**
 * El tema d'un títol sense la fórmula de la tipologia: «Pregunta al Govern a
 * respondre per escrit sobre l'habitatge» → «L'habitatge».
 */
export function temaDeTitol(titol: string, tipologia: string | null | undefined): string {
  const t = titol.trim().replace(/\s+/g, " ");
  const tema = titolSensePrefix(t, codiTipologia(tipologia));
  // Prefixos massa genèrics («Sol·licitud» + «d'informació…»): millor el títol sencer
  return /^(d['’]|de\s|del\s|dels\s)/i.test(tema) ? t : tema;
}

// ─── Neteja del text del BOPC ─────────────────────────────────────────────────

const RE_TRAM = /\b\d{3}-\d{5}\/\d{2}\b/;
const RE_TRAM_LINIA = /^\s*(\d{3}-\d{5}\/\d{2})\s*$/;
const RE_CAPCALERA = /^\s*(Proponents?|Formulació|Presentació|Tramitació|Reg\.\s*\d|RESPOSTA DEL GOVERN|TEXT PRESENTAT|Termini)/;
const RE_SIGNATURA = /^\s*(Barcelona|Palau del Parlament|Parlament de Catalunya|Girona|Lleida|Tarragona),?\s+\d{1,2}\s+d/;

/** Línies de compaginació del PDF (capçaleres, números de pàgina, fascicles). */
function esMobiliari(l: string): boolean {
  const t = l.trim();
  return (
    /^\d{1,4}$/.test(t) ||
    /^BOPC\s+\d+$/.test(t) ||
    /^\d{1,2}\s+d['’e]\s*\S+\s+de\s+\d{4}$/.test(t) ||
    /fascicles?,?\s+fascicle/i.test(t) ||
    /^\d+(\.\d+)+\.\s/.test(t)
  );
}

/** Treu prefixos de compaginació enganxats a una línia de text («BOPC 595      Pregunta…»). */
function treuPrefixos(l: string): string {
  return l.replace(/^\s*BOPC\s+\d+\s{2,}/, (m) => " ".repeat(m.length)).replace(/^\s*\d{1,2}\s+d['’e]\s*\S+\s+de\s+\d{4}\s{2,}/, (m) => " ".repeat(m.length));
}

/** Uneix dues línies: desfà el guionet de partició («car-» + «retera» → «carretera»). */
function uneix(a: string, b: string): string {
  if (!a) return b;
  if (/[A-Za-zÀ-ÿ·]-$/.test(a) && /^[a-zà-ÿ]/.test(b)) return a.slice(0, -1) + b;
  return `${a} ${b}`;
}

const sagnat = (l: string) => l.match(/^\s*/)?.[0].length ?? 0;
const RE_VINYETA = /^\s*(?:[–—•·-]|\d{1,2}[.)]|[a-z]\))\s+/;

/**
 * Línies → paràgrafs. Un paràgraf nou comença amb una línia en blanc, un
 * sagnat de primera línia, una vinyeta o una línia de capçalera.
 */
export function paragrafs(linies: string[]): string[] {
  const out: string[] = [];
  const netes = linies.map(treuPrefixos).filter((l) => !esMobiliari(l));
  const base = Math.min(...netes.filter((l) => l.trim()).map(sagnat), 999);
  let actual = "";
  const tanca = () => {
    if (actual.trim()) out.push(actual.trim().replace(/\s+/g, " "));
    actual = "";
  };
  for (const l of netes) {
    const t = l.trim();
    if (!t) {
      tanca();
      continue;
    }
    // Una línia que comença en minúscula sempre continua el paràgraf (salt de línia del PDF)
    const continua = /^[a-zà-ÿ]/.test(t) && !RE_VINYETA.test(l);
    const nou = !continua && (sagnat(l) > base + 1 || RE_VINYETA.test(l) || RE_CAPCALERA.test(l) || /^A la Mesa del Parlament$/.test(t));
    if (nou) tanca();
    actual = uneix(actual, t);
  }
  tanca();
  return out;
}

// ─── Localització de la iniciativa dins del text ─────────────────────────────

function teCapcaleraDespres(linies: string[], i: number): boolean {
  for (let k = i + 1; k < Math.min(linies.length, i + 9); k++) if (RE_CAPCALERA.test(linies[k])) return true;
  return false;
}

/** Inici del títol que precedeix la línia del número de tramitació. */
function iniciTitol(linies: string[], iTram: number): number {
  let k = iTram;
  while (k > 0 && iTram - k < 6) {
    const prev = linies[k - 1];
    if (!prev.trim() || esMobiliari(prev) || RE_SIGNATURA.test(prev) || RE_TRAM_LINIA.test(prev)) break;
    k--;
  }
  return k;
}

/**
 * Retalla la secció d'una iniciativa (títol, número, capçalera i cos) dins del
 * text d'unes pàgines del BOPC. Ignora el sumari (on el número no va seguit
 * de «Proponent», «Reg.»…). null si no hi surt.
 */
export function seccioIniciativa(text: string, numTram: string): string[] | null {
  const linies = text.replace(/\r/g, "").split("\n");
  const tram = numTram.trim();
  const candidats = linies.map((l, i) => (l.trim() === tram ? i : -1)).filter((i) => i >= 0);
  const iTram = candidats.find((i) => teCapcaleraDespres(linies, i)) ?? null;
  if (iTram === null) return null;
  const inici = iniciTitol(linies, iTram);
  let fi = linies.length;
  for (let j = iTram + 1; j < linies.length; j++) {
    if (RE_TRAM_LINIA.test(linies[j]) && teCapcaleraDespres(linies, j)) {
      fi = iniciTitol(linies, j);
      break;
    }
  }
  return linies.slice(inici, fi);
}

// ─── Anàlisi de la secció ─────────────────────────────────────────────────────

const RE_INTRO = /(d['’]acord amb (el que estableix|l['’]article|els articles)|presenta(?:n)? (la|el|les|els)\b)/i;
const RE_ENCAP = /\b(insta|acorda|manifesta|reconeix|expressa|rebutja|demana|constata|reafirma)\b.*:$/i;

export function analitzaSeccio(linies: string[]): CosAnalitzat {
  const iTram = linies.findIndex((l) => RE_TRAM_LINIA.test(l));
  const titolLinies = iTram > 0 ? linies.slice(0, iTram).filter((l) => !esMobiliari(l)).map((l) => treuPrefixos(l).trim()).filter(Boolean) : [];
  const titol = titolLinies.length ? titolLinies.reduce(uneix, "").replace(/\s+/g, " ") : null;
  const numTram = iTram >= 0 ? linies[iTram].trim() : null;
  const resta = linies.slice(iTram + 1);

  let proponent: string | null = null;
  let registre: string | null = null;
  let esResposta = false;
  const cos: string[] = [];
  for (const p of paragrafs(resta)) {
    const m = p.match(/^(Proponents?|Formulació|Presentació):\s*(.+)$/);
    if (m && !cos.length) proponent = m[2].trim();
    else if (/^Reg\.\s*\d/.test(p) && !cos.length) registre = p;
    else if (/^RESPOSTA DEL GOVERN$/i.test(p)) esResposta = true;
    else if (/^(TEXT PRESENTAT|A la Mesa del Parlament|Moció|Proposta de resolució|Preguntes?|Text)$/i.test(p)) continue;
    else cos.push(p);
  }

  // Signatura: «Barcelona, 23 de setembre de 2026» + signants
  let signatura: CosAnalitzat["signatura"] = null;
  const iSig = cos.findIndex((p) => RE_SIGNATURA.test(p));
  if (iSig >= 0) {
    const sig = cos.splice(iSig);
    const m = sig[0].match(/^([^,]+),\s*(.+?\d{4})\.?\s*(.*)$/);
    const signants = [m?.[3], ...sig.slice(1)].filter((s): s is string => !!s && !!s.trim()).map((s) => s.trim());
    signatura = { lloc: m?.[1]?.trim() ?? null, data: m?.[2]?.trim() ?? null, signants };
  }

  let introduccio: string | null = null;
  if (cos.length > 1 && !esResposta && RE_INTRO.test(cos[0])) introduccio = cos.shift() ?? null;

  let encapcalament: string | null = null;
  const lliures: string[] = [];
  const punts: PuntCos[] = [];
  for (const p of cos) {
    const v = p.match(/^(?:([–—•·-])|(\d{1,2})[.)]|([a-z])\))\s+(.*)$/);
    if (v) {
      punts.push({ marca: v[2] ?? v[3] ?? null, text: v[4].trim() });
    } else if (!punts.length && !encapcalament && RE_ENCAP.test(p) && p.length < 240) {
      encapcalament = p;
    } else if (punts.length && !encapcalament && !esResposta) {
      // Continuació d'un punt partit en dos paràgrafs
      punts[punts.length - 1].text = `${punts[punts.length - 1].text} ${p}`;
    } else {
      lliures.push(p);
    }
  }
  // Si la fórmula acaba amb «:» i no hi ha vinyetes, el que segueix són les preguntes
  return { titol, numTram, proponent, registre, esResposta, introduccio, encapcalament, paragrafs: lliures, punts, signatura };
}

/** Atall: secció + anàlisi. null si la iniciativa no surt en el text. */
export function extreuCos(text: string, numTram: string): CosAnalitzat | null {
  const s = seccioIniciativa(text, numTram);
  if (!s) return null;
  const c = analitzaSeccio(s);
  return c.paragrafs.length || c.punts.length || c.encapcalament ? c : null;
}

// ─── Blocs per a la interfície ────────────────────────────────────────────────

export interface EntradaContingut {
  numTram: string;
  tipologia: string | null;
  titol: string;
  /** Textos del BOPC associats (opcional: el servidor encara no sempre els dona) */
  textos?: TextFont[] | null;
  /** Publicació de la resposta del Govern (tràmit), per enllaçar-la sense text */
  respostaPublicada?: { label: string; href: string | null; data?: string | null } | null;
}

function etiquetaFont(t: TextFont): { label: string; href: string | null } | null {
  if (!t.publicacio && !t.url) return null;
  const pag = t.pagina ? `, pàg. ${t.pagina}` : "";
  const href = t.url ? (t.pagina && !t.url.includes("#") ? `${t.url}#page=${t.pagina}` : t.url) : null;
  return { label: `${t.publicacio ?? "PDF"}${pag}`, href };
}

/**
 * Blocs de contingut d'una iniciativa: primer el que es demana o proposa
 * (del text presentat o, si no n'hi ha, del títol) i, si n'hi ha, la
 * resposta del Govern.
 */
export function blocsIniciativa(e: EntradaContingut): BlocCos[] {
  const clau = clauContingut(e.tipologia ?? e.numTram);
  const base = ETIQUETES_CONTINGUT[clau];
  const blocs: BlocCos[] = [];
  const textos = e.textos ?? [];
  const presentat = textos.filter((t) => !/RESPOSTA/i.test(t.tipus));
  const respostes = textos.filter((t) => /RESPOSTA/i.test(t.tipus));

  for (const t of presentat) {
    const c = extreuCos(t.text, e.numTram);
    if (!c || c.esResposta) continue;
    blocs.push({
      clau: `presentat-${blocs.length}`,
      tipus: base.tipus,
      etiqueta: /APROVAT/i.test(t.tipus) ? "Text aprovat" : base.etiqueta,
      encapcalament: c.encapcalament,
      paragrafs: c.paragrafs,
      punts: c.punts,
      meta: c.proponent,
      signatura: c.signatura,
      font: etiquetaFont(t),
      derivat: false,
    });
    break;
  }
  if (!blocs.length) {
    const tema = temaDeTitol(e.titol, e.tipologia ?? e.numTram);
    blocs.push({
      clau: "titol",
      tipus: base.tipus,
      etiqueta: base.etiqueta,
      encapcalament: null,
      paragrafs: [tema],
      punts: [],
      meta: null,
      signatura: null,
      font: null,
      derivat: true,
    });
  }
  for (const t of respostes) {
    const c = extreuCos(t.text, e.numTram);
    if (!c) continue;
    blocs.push({
      clau: `resposta-${blocs.length}`,
      tipus: "resposta",
      etiqueta: "Resposta del Govern",
      encapcalament: c.encapcalament,
      paragrafs: c.paragrafs,
      punts: c.punts,
      meta: null,
      signatura: c.signatura,
      font: etiquetaFont(t),
      derivat: false,
    });
    break;
  }
  return blocs;
}

/** Text pla d'un bloc (per copiar o per a extractes). */
export function textBloc(b: BlocCos): string {
  const parts = [b.encapcalament, ...b.paragrafs, ...b.punts.map((p) => (p.marca ? `${p.marca}. ${p.text}` : `– ${p.text}`))].filter(Boolean) as string[];
  const sig = b.signatura ? [b.signatura.lloc && b.signatura.data ? `${b.signatura.lloc}, ${b.signatura.data}` : null, ...b.signatura.signants].filter(Boolean).join("\n") : "";
  return [parts.join("\n\n"), sig].filter(Boolean).join("\n\n");
}

/** Extracte d'una línia per a llistes (la primera pregunta o el primer acord). */
export function extracte(b: BlocCos, max = 220): string {
  const t = (b.punts[0]?.text ?? b.paragrafs[0] ?? b.encapcalament ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : t;
}

// ─── Entitats destacades ─────────────────────────────────────────────────────

export type TipusEntitat = "carrec" | "departament" | "govern" | "tram";
export interface Tros {
  text: string;
  entitat?: TipusEntitat;
}

const MAJ = "A-ZÀÁÈÉÍÏÒÓÚÜÇ";
const PARAULA = `[${MAJ}][\\p{L}·'’-]*`;
// Entre paraules del nom: coma, «i» o espai (mai «i el», que ja és una altra entitat)
const CONNECTOR = "(?:,\\s+|\\s+i\\s+|\\s+)(?:d['’]|l['’])?(?!(?:Departament|Govern|Parlament)\\b)";
const CUA = `(?:d['’]|l['’])?${PARAULA}(?:${CONNECTOR}${PARAULA})*`;
const DE = `(?:de|del|d['’])\\s*(?:la\\s+|les\\s+|els\\s+|l['’])?`;
const RE_ENTITATS = new RegExp(
  [
    `(\\b(?:[Vv]ice)?(?:[Cc]onsellera?|[Pp]residenta?)\\s+${DE}${CUA})`,
    `(\\bDepartament\\s+${DE}${CUA})`,
    // Cadenes normals (no plantilles sense interpolació): el minificador de
    // l'SWC les convertia malament (`\\b` → `\\\b`) i el build petava.
    "(\\bGovern(?:\\s+de\\s+la\\s+Generalitat)?\\b)",
    "(\\b\\d{3}-\\d{5}\\/\\d{2}\\b)",
  ].join("|"),
  "gu",
);

/** Parteix un text en trossos marcant càrrecs, departaments, el Govern i números de tramitació. */
export function trossosDestacats(text: string): Tros[] {
  const out: Tros[] = [];
  let ultim = 0;
  for (const m of Array.from(text.matchAll(RE_ENTITATS))) {
    const i = m.index ?? 0;
    // Treu la coma o el connector final que la regex hagi pogut arrossegar
    const valor = m[0].replace(/[,\s]+$/, "");
    if (i > ultim) out.push({ text: text.slice(ultim, i) });
    const entitat: TipusEntitat = m[1] ? "carrec" : m[2] ? "departament" : m[3] ? "govern" : "tram";
    out.push({ text: valor, entitat });
    ultim = i + valor.length;
  }
  if (ultim < text.length) out.push({ text: text.slice(ultim) });
  return out;
}

export const esTram = (s: string) => RE_TRAM.test(s);

// ─── Textos del servidor (part pura) ──────────────────────────────────────────

export type TipusTextIniciativa = "TEXT_PRESENTAT" | "RESPOSTA_GOVERN" | "TEXT_APROVAT";

/** Tipus de text d'una publicació segons la descripció del tràmit del SIAP. */
export function tipusTextDeTramit(descripcio: string | null | undefined): TipusTextIniciativa {
  const d = (descripcio ?? "").toLowerCase();
  if (/respost/.test(d)) return "RESPOSTA_GOVERN";
  if (/aprovad|text aprovat|adopci|acord/.test(d)) return "TEXT_APROVAT";
  return "TEXT_PRESENTAT";
}

/** Cert si un tràmit és la publicació (o la recepció) d'una resposta del Govern. */
export function esTramitResposta(descripcio: string | null | undefined): boolean {
  return /respost/i.test(descripcio ?? "");
}

/**
 * Text de les pàgines `pagina` i `pagina + 1` (1-based) d'un document extret
 * per pàgines (una iniciativa sovint continua a la pàgina següent). null si la
 * pàgina no hi és.
 */
export function textDePagines(pagines: unknown, pagina: number | null | undefined): string | null {
  if (!Array.isArray(pagines) || !pagina || pagina < 1 || pagina > pagines.length) return null;
  const t = pagines.slice(pagina - 1, pagina + 1).map((p) => (typeof p === "string" ? p : "")).join("\n");
  return t.trim() ? t : null;
}

/**
 * Extracte d'una línia i cos (text pla) a partir dels textos d'una iniciativa:
 * el primer bloc NO derivat del títol. null si cap text del BOPC conté la iniciativa.
 */
export function contingutDeTextos(e: EntradaContingut): { extracte: string; cos: string } | null {
  const b = blocsIniciativa(e).find((x) => !x.derivat && x.tipus !== "resposta");
  if (!b) return null;
  const ex = extracte(b);
  return ex ? { extracte: ex, cos: textBloc(b).slice(0, 20_000) } : null;
}
