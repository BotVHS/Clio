/**
 * Junta de Govern Local (JGL) — part pura (client + servidor).
 *
 * Les actes de la JGL (p. ex. les d'esPublico Gestiona) tenen una estructura
 * molt regular:
 *
 *   capçalera  → JGL/2026/33, tipus de convocatòria, data, durada, lloc,
 *                assistents i excusats
 *   apartats   → A) APROVACIÓ DE L'ESBORRANY..., B) PROPOSTES D'ACORD,
 *                C) DONAR COMPTE, D) ASSUMPTES D'URGÈNCIA...
 *   acords     → «Expedient 9075/2026. APROVAR ELS AJUTS...», resultat
 *                (Favorable...), tipus de votació i de majoria, vots, fets i
 *                fonaments de dret i «Resolució:»
 *   annexos    → després de «ÍNDEX D'ANNEXOS»
 *
 * `parsejarActaJunta` en treu una estructura determinista (sense IA) que es
 * desa a MunicipiJunta / MunicipiJuntaAcord. Després, la IA de l'espai
 * (lib/municipi-juntes-server.ts) hi afegeix resum, categoria i rellevància.
 */

import { z } from "zod";
import { datesEnLletres, datesNumeriques } from "./municipi-decrets-text";

// ─── Tipus ────────────────────────────────────────────────────────────────────

export interface PersonaJunta {
  nom: string;
  carrec: string | null;
  grup: string | null;
}

export interface VotsJunta {
  aFavor: number;
  enContra: number;
  abstencions: number;
  absents: number;
}

export interface AcordParsejat {
  ordre: number;
  seccio: string | null;
  seccioTitol: string | null;
  expedient: string | null;
  titol: string;
  resultat: string | null;
  tipusVotacio: string | null;
  tipusMajoria: string | null;
  vots: VotsJunta | null;
  text: string;
  resolucio: string | null;
  importTotal: number | null;
  beneficiaris: string[];
  categoria: CategoriaAcord;
}

export interface ActaParsejada {
  numero: string | null;
  data: Date | null;
  tipusConvocatoria: string | null;
  durada: string | null;
  lloc: string | null;
  assistents: PersonaJunta[];
  excusats: PersonaJunta[];
  acords: AcordParsejat[];
  /** Text dels annexos (després de l'índex d'annexos) */
  annexos: string | null;
}

// ─── Categories ───────────────────────────────────────────────────────────────

export const CATEGORIES_ACORD = [
  { id: "ACTA", label: "Aprovació d'acta", color: "slate" },
  { id: "CONTRACTACIO", label: "Contractació", color: "indigo" },
  { id: "CONVENI", label: "Conveni", color: "sky" },
  { id: "SUBVENCIO", label: "Subvenció", color: "violet" },
  { id: "AJUTS_SOCIALS", label: "Ajuts socials", color: "pink" },
  { id: "DESPESA", label: "Despesa i factures", color: "amber" },
  { id: "LLICENCIA", label: "Llicència urbanística", color: "teal" },
  { id: "URBANISME", label: "Urbanisme i obres", color: "emerald" },
  { id: "PATRIMONI", label: "Patrimoni i cessions", color: "orange" },
  { id: "PERSONAL", label: "Personal", color: "cyan" },
  { id: "TRIBUTS", label: "Tributs i preus públics", color: "lime" },
  { id: "SEGURETAT", label: "Seguretat i civisme", color: "red" },
  { id: "ALTRE", label: "Altres", color: "gray" },
] as const;

export type CategoriaAcord = (typeof CATEGORIES_ACORD)[number]["id"];
export const CATEGORIA_ACORD_IDS = CATEGORIES_ACORD.map((c) => c.id) as [CategoriaAcord, ...CategoriaAcord[]];

export function categoriaAcordInfo(id: string | null | undefined): { id: string; label: string; color: string } {
  return CATEGORIES_ACORD.find((c) => c.id === id) ?? CATEGORIES_ACORD[CATEGORIES_ACORD.length - 1];
}

function sensePunts(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
}

/** Categoria per paraules clau del títol (la IA la pot refinar). */
export function categoriaPerTitol(titol: string): CategoriaAcord {
  const t = sensePunts(titol);
  if (/ACTA DE LA SESSIO/.test(t)) return "ACTA";
  if (/URGENCIA SOCIAL|AJUTS? (D'|DE )?(URGENCIA|LLOGUER|SOCIAL)|PRESTACIO/.test(t)) return "AJUTS_SOCIALS";
  if (/LLICENCIA D.OBR|OBRA MAJOR|LLICENCIA URBANISTICA|LLICENCIA D.ACTIVITAT/.test(t)) return "LLICENCIA";
  if (/CONVENI/.test(t)) return "CONVENI";
  if (/SUBVENCI/.test(t)) return "SUBVENCIO";
  if (/PRORROGA|CONTRACTE|CONTRACTACIO|ADJUDICA|LICITACIO|ENCARREC|PLEC/.test(t)) return "CONTRACTACIO";
  if (/POLICIA|SEGURETAT|CIVISME|SANCIO|VIDEOVIGILANCIA/.test(t)) return "SEGURETAT";
  if (/PERSONAL|PLACA|PLACES|NOMENAMENT|BORSA|RETRIBUCI|PRODUCTIVITAT|DIETES|TRIBUNAL|PROCES DE (PROVISIO|SELECCIO)/.test(t)) return "PERSONAL";
  if (/CESSIO|PATRIMONI|LLOGUER|ARRENDAMENT|FINCA|IMMOBLE|DEVOLUCIO DE LES? (GARANTI|FIANC)/.test(t)) return "PATRIMONI";
  if (/TAXA|PREU PUBLIC|PREUS PUBLICS|IMPOST|TRIBUT|LIQUIDACIO|BONIFICACIO/.test(t)) return "TRIBUTS";
  if (/CERTIFICACIO|PROJECTE|OBRES|URBANITZACIO|PLA ESPECIAL|PLANEJAMENT/.test(t)) return "URBANISME";
  if (/RECONEIXEMENT DE L.OBLIGACIO|AUTORITZAR, DISPOSAR|FACTUR|DESPESA|PAGAMENT/.test(t)) return "DESPESA";
  return "ALTRE";
}

// ─── Utilitats de text ────────────────────────────────────────────────────────

/** Línies de soroll de les plataformes de signatura (peu i capçalera de cada pàgina). */
const SOROLL = [
  /^Codi Validaci[oó]/i,
  /^Verificaci[oó]:/i,
  /^https?:\/\//i,
  /^Document signat electr[oò]nicament/i,
  /^ACTA DE JUNTA DE GOVERN\s*$/i,
  /^N[úu]mero:\s*\d{4}-\d+\s*(Data:.*)?$/i,
  /^Data:\s*\d{1,2}\/\d{1,2}\/\d{4}\s*$/,
  /^Data Signatura:/i,
  /^HASH:/i,
  /^---$/,
  /^\(?\d+ de \d+\)?$/,
  /^P[àa]gina \d+/i,
  /^Votaci[oó]\s+A favor\s+En contra/i,
  /^(Primera|Segona)\s+\d+\s+\d+\s+\d+\s+\d+\s*$/i,
  /^DOCUMENT SIGNAT ELECTR[OÒ]NICAMENT\s*$/i,
];

/** Neteja el text extret: treu el soroll de pàgina i els talls «…Codi Validació: ...» enganxats. */
export function netejarTextActa(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    let l = raw.replace(/\t/g, " ").replace(/\s+$/g, "");
    // «FONAMENTS DE DRET:Codi Validació: XXXX» → «FONAMENTS DE DRET:»
    l = l.replace(/\s*Codi Validaci[oó]:.*$/i, "");
    const t = l.trim();
    if (!t) continue;
    if (SOROLL.some((r) => r.test(t))) continue;
    out.push(t);
  }
  return out;
}

/** «2.855,00» → 2855 ; «782,92» → 782.92 */
export function parseImportCa(s: string): number | null {
  const n = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

const RE_IMPORT = /(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})\s*(?:€|EUR|euros)/gi;

/** Import de l'acord: «import total de X €» si hi és; si no, el més alt de la resolució. */
export function importAcord(resolucio: string | null, text: string): number | null {
  const font = resolucio || text;
  const total = font.match(/import\s+total\s+(?:de\s+)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})\s*(?:€|EUR|euros)/i);
  if (total) return parseImportCa(total[1]);
  let max: number | null = null;
  for (const m of Array.from(font.matchAll(RE_IMPORT))) {
    const v = parseImportCa(m[1]);
    if (v != null && (max == null || v > max)) max = v;
  }
  return max;
}

/** Beneficiaris identificats amb NIF («EUROCOP SECURITY SISTEMS SL amb NIF B-84137470»). */
export function beneficiarisAcord(text: string, max = 12): string[] {
  const out: string[] = [];
  const vist = new Set<string>();
  const re = /(?:^|[\s,;:(])((?:[A-ZÀ-Ú0-9][\wÀ-ú'’.·&-]*\s){1,8}?(?:[A-ZÀ-Ú0-9][\wÀ-ú'’.·&-]*))\s*,?\s*(?:amb\s+)?(?:NIF|CIF)\s*(?:n[úu]m\.?\s*)?:?\s*([A-Z]-?\d{7,8}-?[A-Z0-9]?)/g;
  for (const m of Array.from(text.matchAll(re))) {
    const nom = m[1].replace(/^(a|de|l'|la|el|amb|empresa|entitat)\s+/i, "").trim();
    // Només noms "propis": almenys una majúscula inicial i no paraules genèriques
    if (nom.length < 3 || /^(amb|i|de|la|el)$/i.test(nom)) continue;
    const k = m[2].replace(/-/g, "");
    if (vist.has(k)) continue;
    vist.add(k);
    out.push(`${nom} (${m[2]})`);
    if (out.length >= max) break;
  }
  return out;
}

function persona(linia: string): PersonaJunta {
  const parts = linia.split(",").map((p) => p.trim()).filter(Boolean);
  const nom = parts[0] ?? linia.trim();
  const resta = parts.slice(1).join(", ");
  const grup = resta.match(/grup municipal (?:de |d'|d’)?(.+)$/i)?.[1]?.trim() ?? null;
  const carrec = resta.replace(/,?\s*(del\s+)?grup municipal (?:de |d'|d’)?.+$/i, "").replace(/\s+del?$/i, "").trim() || null;
  return { nom: titleCase(nom), carrec, grup };
}

/** «ALBERT CASTELLS VILALTA» → «Albert Castells Vilalta» (manté «X.» i partícules). */
export function titleCase(nom: string): string {
  if (nom !== nom.toUpperCase()) return nom;
  return nom
    .toLowerCase()
    .split(/(\s+|-)/)
    .map((w, i) => (i > 0 && /^(de|del|i|la|les|dels)$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join("")
    .replace(/\b(D|L)'(\w)/g, (_m, a: string, b: string) => `${a.toLowerCase()}'${b.toUpperCase()}`);
}

/** Línies de persones (assistents/excusats): una per línia, amb continuacions. */
function llistaPersones(linies: string[]): PersonaJunta[] {
  const out: string[] = [];
  for (const l of linies) {
    // Una persona nova comença amb un nom en majúscules seguit de coma
    if (/^[A-ZÀ-ÚÑÇ][A-ZÀ-ÚÑÇ.'’\s-]{3,},/.test(l) || !out.length) out.push(l);
    else out[out.length - 1] += ` ${l}`;
  }
  return out.map(persona);
}

// ─── Parser ───────────────────────────────────────────────────────────────────

const RE_SECCIO = /^([A-H])\)\s+([A-ZÀ-ÚÇÑ'’´`·\s,.-]{4,})$/;
const RE_EXPEDIENT = /^Expedient\s+(?:n[úu]m\.?\s*:?\s*)?(\d{1,7}\/\d{4})\s*\.?\s*(.*)$/i;
const RE_RESULTAT = /^(Favorable|Desfavorable|Aprovat|Aprovada|Denegat|Retirat|Retirada|Sobre la taula|Ajornat|Ajornada|Queda assabentada?|No aprovat|Rebutjat|Rebutjada)\b(.*)$/i;
const RE_VOTS = /A favor:\s*(\d+)\s*,\s*En contra:\s*(\d+)\s*,\s*Abstencions:\s*(\d+)\s*(?:,\s*Absents:\s*(\d+))?/i;
const RE_ANNEXOS = /^ÍNDEX D['’]ANNEXOS/i;

/** Línia de títol: (gairebé) tota en majúscules — tolera «10a», «1r», «i». */
function esTitolMajuscules(l: string): boolean {
  const lletres = l.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (lletres.length < 4) return false;
  const minuscules = lletres.replace(/[^a-zß-ÿ]/g, "").length;
  return minuscules / lletres.length <= 0.12;
}

function valorDespresDe(linies: string[], etiqueta: RegExp): string | null {
  for (let i = 0; i < linies.length; i++) {
    const m = linies[i].match(etiqueta);
    if (!m) continue;
    const resta = linies[i].slice(m[0].length).trim();
    if (resta) return resta;
    return linies[i + 1]?.trim() || null;
  }
  return null;
}

export function parsejarActaJunta(text: string): ActaParsejada {
  const linies = netejarTextActa(text);
  const iAnnexos = linies.findIndex((l) => RE_ANNEXOS.test(l));
  const cos = iAnnexos >= 0 ? linies.slice(0, iAnnexos) : linies;
  const annexos = iAnnexos >= 0 ? linies.slice(iAnnexos).join("\n") : null;

  // ── Capçalera
  const iPrimeraSeccio = cos.findIndex((l) => RE_SECCIO.test(l));
  const cap = iPrimeraSeccio >= 0 ? cos.slice(0, iPrimeraSeccio) : cos.slice(0, 60);
  const capText = cap.join("\n");
  const numero = capText.match(/\bJGL\/\d{4}\/\d+\b/)?.[0] ?? text.match(/\bJGL\/\d{4}\/\d+\b/)?.[0] ?? null;
  const dataText = valorDespresDe(cap, /^Data:/i);
  const data: Date | null = (dataText ? datesEnLletres(dataText)[0] ?? datesNumeriques(dataText)[0] : undefined) ?? datesEnLletres(capText)[0] ?? null;
  const tipusConvocatoria = valorDespresDe(cap, /^Tipus de convocat[òo]ria:/i);
  const durada = valorDespresDe(cap, /^Durada:/i);
  const lloc = valorDespresDe(cap, /^Lloc:/i);

  const iAssist = cap.findIndex((l) => /^Hi assisteixen:?/i.test(l));
  const iExcusa = cap.findIndex((l) => /^Excusa(?:n)? la seva assist[eè]ncia:?|^Excusen/i.test(l));
  const iOberta = cap.findIndex((l) => /^Oberta la sessi[oó]/i.test(l));
  const fiAssist = [iExcusa, iOberta, cap.length].filter((x) => x > iAssist).sort((a, b) => a - b)[0];
  const assistents = iAssist >= 0 ? llistaPersones(cap.slice(iAssist + 1, fiAssist).filter((l) => !/^(Absents?|No assisteix)/i.test(l))) : [];
  const fiExcusa = [iOberta, cap.length].filter((x) => x > iExcusa).sort((a, b) => a - b)[0];
  const excusats = iExcusa >= 0 ? llistaPersones(cap.slice(iExcusa + 1, fiExcusa)) : [];

  // ── Acords
  const acords: AcordParsejat[] = [];
  let seccio: string | null = null;
  let seccioTitol: string | null = null;
  let actual: { cap: string[]; cos: string[]; seccio: string | null; seccioTitol: string | null; expedient: string | null; titolTancat: boolean } | null = null;

  const tancar = () => {
    if (!actual) return;
    const a = actual;
    actual = null;
    const titol = a.cap.join(" ").replace(/\s+/g, " ").replace(/\s*\.\s*$/, "").trim();
    let resultat: string | null = null;
    let tipusVotacio: string | null = null;
    let tipusMajoria: string | null = null;
    let vots: VotsJunta | null = null;
    const cosNet: string[] = [];
    for (const l of a.cos) {
      const r: RegExpMatchArray | null = !resultat ? l.match(RE_RESULTAT) : null;
      if (r && (/Tipus de/i.test(l) || l.trim().split(/\s+/).length <= 3)) {
        resultat = r[1].charAt(0).toUpperCase() + r[1].slice(1).toLowerCase();
        tipusVotacio = l.match(/Tipus de votaci[oó]:\s*([^:]+?)(?=\s+Tipus de majoria|$)/i)?.[1]?.trim() ?? tipusVotacio;
        tipusMajoria = l.match(/Tipus de majoria:\s*(.+)$/i)?.[1]?.trim() ?? tipusMajoria;
        continue;
      }
      if (/^Tipus de votaci[oó]:/i.test(l)) {
        tipusVotacio = l.replace(/^Tipus de votaci[oó]:\s*/i, "").trim() || tipusVotacio;
        continue;
      }
      if (/^Tipus de majoria:/i.test(l)) {
        tipusMajoria = l.replace(/^Tipus de majoria:\s*/i, "").trim() || tipusMajoria;
        continue;
      }
      const v = l.match(RE_VOTS);
      if (v) {
        if (!vots) vots = { aFavor: +v[1], enContra: +v[2], abstencions: +v[3], absents: v[4] ? +v[4] : 0 };
        continue;
      }
      if (/^(Votaci[oó]|A favor|En contra|Abstencions|Absents|Primera|\d+)$/i.test(l)) continue;
      cosNet.push(l);
    }
    const textAcord = cosNet.join("\n").trim();
    const iRes = cosNet.findIndex((l) => /^Resoluci[oó]:?\s*$/i.test(l));
    const resolucio = iRes >= 0 ? cosNet.slice(iRes + 1).join("\n").trim() || null : null;
    if (!titol && !textAcord) return;
    acords.push({
      ordre: acords.length + 1,
      seccio: a.seccio,
      seccioTitol: a.seccioTitol,
      expedient: a.expedient,
      titol: titol || "Acord sense títol",
      resultat,
      tipusVotacio,
      tipusMajoria,
      vots,
      text: textAcord,
      resolucio,
      importTotal: importAcord(resolucio, textAcord),
      beneficiaris: beneficiarisAcord(textAcord),
      categoria: categoriaPerTitol(titol),
    });
  };

  for (let i = Math.max(0, iPrimeraSeccio); i < cos.length; i++) {
    const l = cos[i];
    const s = l.match(RE_SECCIO);
    if (s && esTitolMajuscules(s[2])) {
      tancar();
      seccio = s[1];
      seccioTitol = s[2].replace(/\s+/g, " ").trim();
      continue;
    }
    if (/^No hi ha assumptes\.?$/i.test(l)) continue;
    const e = l.match(RE_EXPEDIENT);
    if (e) {
      tancar();
      actual = { cap: e[2] ? [e[2]] : [], cos: [], seccio, seccioTitol, expedient: e[1], titolTancat: false };
      continue;
    }
    if (!actual) {
      // Punt sense expedient (p. ex. «APROVACIÓ DE L'ACTA DE LA SESSIÓ ANTERIOR»)
      if (seccio && esTitolMajuscules(l)) actual = { cap: [l], cos: [], seccio, seccioTitol, expedient: null, titolTancat: false };
      continue;
    }
    if (!actual.titolTancat) {
      // El títol continua (en majúscules) fins al resultat de la votació
      if (RE_RESULTAT.test(l) || RE_VOTS.test(l) || /^Tipus de/i.test(l) || !esTitolMajuscules(l)) actual.titolTancat = true;
      else {
        actual.cap.push(l);
        continue;
      }
    }
    actual.cos.push(l);
  }
  tancar();

  return { numero, data, tipusConvocatoria, durada, lloc, assistents, excusats, acords, annexos };
}

// ─── Anàlisi IA d'una sessió ──────────────────────────────────────────────────

export const IA_ESTATS_JUNTA = ["PENDENT", "PROCESSANT", "COMPLETAT", "ERROR"] as const;
export type IaEstatJunta = (typeof IA_ESTATS_JUNTA)[number];

export const TIPUS_ALERTA_ACORD = ["IMPORT_ELEVAT", "PRORROGA", "URGENCIA", "BENEFICIARI_RECURRENT", "SENSE_CONCURRENCIA", "MANCA_INFORMACIO", "INTERES_POLITIC", "ALTRE"] as const;
export const TIPUS_ALERTA_ACORD_LABEL: Record<(typeof TIPUS_ALERTA_ACORD)[number], string> = {
  IMPORT_ELEVAT: "Import elevat",
  PRORROGA: "Pròrroga",
  URGENCIA: "Urgència",
  BENEFICIARI_RECURRENT: "Beneficiari recurrent",
  SENSE_CONCURRENCIA: "Sense concurrència",
  MANCA_INFORMACIO: "Manca d'informació",
  INTERES_POLITIC: "Interès polític",
  ALTRE: "Altres",
};

export const analisiAcordSchema = z.object({
  ordre: z.coerce.number().int(),
  resum: z.string().default(""),
  categoria: z.string().default("ALTRE"),
  rellevancia: z.coerce.number().int().min(1).max(5).catch(2),
  importTotal: z.coerce.number().nullable().optional().catch(null),
  beneficiaris: z.array(z.string()).default([]).catch([]),
  alertes: z
    .array(z.object({ tipus: z.string().default("ALTRE"), text: z.string() }))
    .default([])
    .catch([]),
  temes: z.array(z.string()).default([]).catch([]),
});
export type AnalisiAcordIA = z.infer<typeof analisiAcordSchema>;

export const analisiJuntaSchema = z.object({
  resum: z.string().default(""),
  acords: z.array(analisiAcordSchema).default([]),
});
export type AnalisiJuntaIA = z.infer<typeof analisiJuntaSchema>;

export const SYSTEM_ANALISI_JUNTA = `Ets un analista expert en administració local catalana que fiscalitza les actes de la Junta de Govern Local per a regidors i assessors de l'oposició.
Reps els acords d'una sessió (amb un número d'ordre) i en retornes una fitxa breu de cadascun, en CATALÀ i en JSON vàlid:
{
  "resum": "2-4 frases: què s'ha aprovat a la sessió i què és políticament rellevant",
  "acords": [
    {
      "ordre": 1,
      "resum": "1-2 frases clares (qui, què, quant)",
      "categoria": "ACTA | CONTRACTACIO | CONVENI | SUBVENCIO | AJUTS_SOCIALS | DESPESA | LLICENCIA | URBANISME | PATRIMONI | PERSONAL | TRIBUTS | SEGURETAT | ALTRE",
      "rellevancia": 1-5 (1 rutinari, 5 molt rellevant políticament o econòmicament),
      "importTotal": número en euros o null,
      "beneficiaris": ["empreses, entitats o administracions beneficiàries (no persones físiques)"],
      "alertes": [{ "tipus": "IMPORT_ELEVAT | PRORROGA | URGENCIA | BENEFICIARI_RECURRENT | SENSE_CONCURRENCIA | MANCA_INFORMACIO | INTERES_POLITIC | ALTRE", "text": "per què mereix atenció" }],
      "temes": ["2-4 temes curts"]
    }
  ]
}
Regles: no inventis dades; no anomenis persones físiques beneficiàries d'ajuts socials (protecció de dades); una alerta només si té fonament en el text. Retorna NOMÉS el JSON.`;

/** Prompt d'usuari: acords numerats amb el text retallat perquè hi càpiga tota la sessió. */
export function construirPromptJunta(
  junta: { numero: string | null; data: Date | string | null },
  acords: Array<{ ordre: number; expedient: string | null; titol: string; resultat: string | null; resolucio: string | null; text: string }>,
  maxCaracters = 120_000
): string {
  const perAcord = Math.max(800, Math.floor(maxCaracters / Math.max(1, acords.length)));
  const data = junta.data ? new Date(junta.data).toISOString().slice(0, 10) : "—";
  const blocs = acords.map((a) => {
    const cos = (a.resolucio ? `RESOLUCIÓ:\n${a.resolucio}\n\nFETS:\n${a.text}` : a.text).slice(0, perAcord);
    return `### Acord ${a.ordre}${a.expedient ? ` · Expedient ${a.expedient}` : ""}\nTÍTOL: ${a.titol}\nRESULTAT: ${a.resultat ?? "—"}\n${cos}`;
  });
  return `Sessió de la Junta de Govern Local ${junta.numero ?? ""} del ${data}.\n\n${blocs.join("\n\n")}`;
}

/** Text per a l'embedding d'un acord (cerca semàntica). */
export function textEmbeddingAcord(a: { titol: string; resum?: string | null; resolucio?: string | null; text: string; beneficiaris?: string[]; categoria?: string | null }): string {
  return [
    a.titol,
    a.resum ?? "",
    a.categoria ? `Categoria: ${categoriaAcordInfo(a.categoria).label}` : "",
    a.beneficiaris?.length ? `Beneficiaris: ${a.beneficiaris.join(", ")}` : "",
    (a.resolucio || a.text).slice(0, 4000),
  ]
    .filter(Boolean)
    .join("\n");
}

// ─── Contractes de l'API ──────────────────────────────────────────────────────

export interface JuntaLlista {
  id: string;
  numero: string | null;
  data: string;
  tipusConvocatoria: string | null;
  numAcords: number;
  importTotal: number | null;
  resum: string | null;
  iaEstat: string | null;
  fitxerNom: string | null;
  createdAt: string;
  /** Recompte d'acords per categoria */
  categories: Record<string, number>;
}

export interface AcordJunta {
  id: string;
  juntaId: string;
  ordre: number;
  seccio: string | null;
  seccioTitol: string | null;
  expedient: string | null;
  titol: string;
  resultat: string | null;
  tipusVotacio: string | null;
  tipusMajoria: string | null;
  vots: VotsJunta | null;
  text: string;
  resolucio: string | null;
  importTotal: number | null;
  beneficiaris: string[];
  categoria: string | null;
  resum: string | null;
  rellevancia: number | null;
  alertes: Array<{ tipus: string; text: string }>;
  temes: string[];
}

export interface JuntaDetall extends Omit<JuntaLlista, "categories"> {
  durada: string | null;
  lloc: string | null;
  assistents: PersonaJunta[];
  excusats: PersonaJunta[];
  iaError: string | null;
  iaModel: string | null;
  pagines: number | null;
  teFitxer: boolean;
  acords: AcordJunta[];
}

/** Resultat d'importar un fitxer. */
export interface ResultatImportJunta {
  filename: string;
  ok: boolean;
  id?: string;
  numero?: string | null;
  acords?: number;
  duplicat?: { id: string; numero: string | null };
  error?: string;
}

/** Acord trobat pel cercador (de la JGL). */
export interface AcordHit {
  id: string;
  juntaId: string;
  juntaNumero: string | null;
  data: string;
  expedient: string | null;
  titol: string;
  resum: string | null;
  categoria: string | null;
  importTotal: number | null;
  extracte: string;
  score: number;
  coincidencia: "semantica" | "literal" | "ambdues";
}

/** Refà els paràgrafs d'un text extret del PDF: uneix les línies tallades a mitja frase. */
export function refluirText(text: string): string {
  return text
    .split("\n")
    .reduce<string[]>((acc, l) => {
      const prev = acc[acc.length - 1];
      if (prev !== undefined && !/[.:;]\s*$/.test(prev) && !/^([A-ZÀ-Ú]{3,}\.|[a-z]\)|\d+[.)-]|[-•–])\s/.test(l)) acc[acc.length - 1] = `${prev} ${l}`;
      else acc.push(l);
      return acc;
    }, [])
    .join("\n");
}

export function fmtEur(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toLocaleString("ca-ES", { style: "currency", currency: "EUR", maximumFractionDigits: n >= 1000 ? 0 : 2 });
}
