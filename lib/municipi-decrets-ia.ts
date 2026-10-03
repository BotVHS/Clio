/**
 * Anàlisi IA profunda dels decrets d'alcaldia — part pura (client + servidor).
 *
 * Conté el contracte de l'anàlisi (versió 1): taxonomia de categories, tipus
 * d'acte i d'alerta, l'esquema zod de la sortida normalitzada, el prompt per
 * al model propi (runpod/decrets-llm, Qwen/Qwen3.5-9B), la reparació del JSON
 * que retorna el model i la normalització (sense inventar res: el que no és
 * vàlid queda null o buit).
 *
 * La part de servidor (BD, cua, embeddings) és a municipi-decrets-ia-server.ts.
 */

import { z } from "zod";
import { buildEmbeddingTextDecret } from "./embeddings";

export const ANALISI_VERSIO = 1;

// ─── Taxonomia ────────────────────────────────────────────────────────────────

export const CATEGORIES_DECRET = [
  { id: "CONTRACTACIO", label: "Contractació", color: "#2563eb", desc: "adjudicacions, contractes menors, pròrrogues, certificacions d'obra" },
  { id: "SUBVENCIONS", label: "Subvencions", color: "#7c3aed", desc: "concessió, justificació o revocació d'ajuts i subvencions" },
  { id: "PERSONAL", label: "Personal", color: "#0891b2", desc: "nomenaments, contractacions de personal, retribucions, borses, permisos" },
  { id: "URBANISME_LLICENCIES", label: "Urbanisme i llicències", color: "#ca8a04", desc: "llicències d'obres, planejament, disciplina urbanística" },
  { id: "ACTIVITATS_COMERC", label: "Activitats i comerç", color: "#ea580c", desc: "llicències d'activitat, terrasses, mercats, comerç" },
  { id: "SANCIONS", label: "Sancions", color: "#dc2626", desc: "expedients sancionadors (no de trànsit ni de seguretat ciutadana específica)" },
  { id: "SEGURETAT_CIUTADANA", label: "Seguretat ciutadana", color: "#b91c1c", desc: "policia local, furts, robatoris, ocupacions, incivisme, convivència" },
  { id: "HISENDA_TRIBUTS", label: "Hisenda i tributs", color: "#059669", desc: "liquidacions, impostos, taxes, devolucions, factures, pagaments" },
  { id: "PRESSUPOST_MODIFICACIO", label: "Pressupost", color: "#16a34a", desc: "modificacions de crèdit, generacions, transferències, liquidació del pressupost" },
  { id: "PATRIMONI", label: "Patrimoni", color: "#65a30d", desc: "béns municipals, cessions, lloguers, inventari" },
  { id: "SERVEIS_SOCIALS", label: "Serveis socials", color: "#db2777", desc: "ajuts socials, dependència, emergència social" },
  { id: "HABITATGE", label: "Habitatge", color: "#c026d3", desc: "habitatge social, desnonaments, ajuts al lloguer" },
  { id: "MEDI_AMBIENT_RESIDUS", label: "Medi ambient i residus", color: "#15803d", desc: "residus, neteja, enllumenat, energia, sostenibilitat" },
  { id: "MOBILITAT_TRANSIT", label: "Mobilitat i trànsit", color: "#0284c7", desc: "sancions de trànsit, aparcament, senyalització, transport" },
  { id: "VIA_PUBLICA_OBRES", label: "Via pública i obres", color: "#a16207", desc: "obres municipals, ocupació de via pública, manteniment" },
  { id: "ORGANITZACIO_DELEGACIONS", label: "Organització i delegacions", color: "#475569", desc: "delegacions de competències, cartipàs, convocatòries d'òrgans" },
  { id: "PADRO_ESTADISTICA", label: "Padró", color: "#64748b", desc: "altes i baixes del padró, estadística" },
  { id: "EDUCACIO", label: "Educació", color: "#4f46e5", desc: "escoles, llars d'infants, beques" },
  { id: "CULTURA_ESPORTS_FESTES", label: "Cultura, esports i festes", color: "#e11d48", desc: "festes majors, actes culturals, equipaments esportius" },
  { id: "SALUT_PUBLICA", label: "Salut pública", color: "#0d9488", desc: "sanitat, plagues, animals, salubritat" },
  { id: "RESPONSABILITAT_PATRIMONIAL", label: "Responsabilitat patrimonial", color: "#9333ea", desc: "reclamacions d'indemnització a l'Ajuntament" },
  { id: "JUDICIAL_RECURSOS", label: "Judicial i recursos", color: "#7f1d1d", desc: "recursos administratius, contenciosos, defensa jurídica" },
  { id: "ALTRES", label: "Altres", color: "#94a3b8", desc: "qualsevol altra matèria" },
] as const;

export type CategoriaDecret = (typeof CATEGORIES_DECRET)[number]["id"];
export const CATEGORIA_IDS = CATEGORIES_DECRET.map((c) => c.id) as [CategoriaDecret, ...CategoriaDecret[]];

const CAT_MAP = new Map<string, (typeof CATEGORIES_DECRET)[number]>(CATEGORIES_DECRET.map((c) => [c.id, c]));

export function categoriaInfo(id: string | null | undefined): { id: string; label: string; color: string } {
  const c = id ? CAT_MAP.get(id) : undefined;
  return c ? { id: c.id, label: c.label, color: c.color } : { id: id || "ALTRES", label: id ? id : "Sense categoria", color: "#94a3b8" };
}

export const TIPUS_ACTE = [
  "ADJUDICACIO", "APROVACIO", "CONCESSIO", "DENEGACIO", "SANCIO", "NOMENAMENT",
  "DELEGACIO", "LIQUIDACIO", "CONTRACTACIO_PERSONAL", "ALTRE",
] as const;
export type TipusActe = (typeof TIPUS_ACTE)[number];

export const TIPUS_ACTE_LABEL: Record<TipusActe, string> = {
  ADJUDICACIO: "Adjudicació", APROVACIO: "Aprovació", CONCESSIO: "Concessió", DENEGACIO: "Denegació",
  SANCIO: "Sanció", NOMENAMENT: "Nomenament", DELEGACIO: "Delegació", LIQUIDACIO: "Liquidació",
  CONTRACTACIO_PERSONAL: "Contractació de personal", ALTRE: "Altre",
};

export const TIPUS_ALERTA = [
  "FRACCIONAMENT", "IMPORT_ELEVAT", "URGENCIA_INJUSTIFICADA", "ADJUDICATARI_RECURRENT", "MANCA_MOTIVACIO",
  "POSSIBLE_CONFLICTE_INTERESSOS", "TERMINI_IMMINENT", "CONTRADIU_ACORD_PLE", "ALTRE",
] as const;
export type TipusAlerta = (typeof TIPUS_ALERTA)[number];

export const TIPUS_ALERTA_LABEL: Record<TipusAlerta, string> = {
  FRACCIONAMENT: "Possible fraccionament",
  IMPORT_ELEVAT: "Import elevat",
  URGENCIA_INJUSTIFICADA: "Urgència injustificada",
  ADJUDICATARI_RECURRENT: "Adjudicatari recurrent",
  MANCA_MOTIVACIO: "Manca de motivació",
  POSSIBLE_CONFLICTE_INTERESSOS: "Possible conflicte d'interessos",
  TERMINI_IMMINENT: "Termini imminent",
  CONTRADIU_ACORD_PLE: "Contradiu un acord de ple",
  ALTRE: "Altres",
};

export const TIPUS_BENEFICIARI = ["EMPRESA", "ENTITAT", "PERSONA_FISICA", "ADMINISTRACIO"] as const;
export type TipusBeneficiari = (typeof TIPUS_BENEFICIARI)[number];

/** Creuament amb els plens (relacionsPle) */
export const TIPUS_RELACIO_ORIGEN = ["ACORD", "COMPROMIS"] as const;
export const TIPUS_RELACIO_PLE = ["CONTRADIU", "COMPLEIX", "DESENVOLUPA", "RELACIONAT"] as const;
export type TipusRelacioPle = (typeof TIPUS_RELACIO_PLE)[number];
export const TIPUS_RELACIO_PLE_LABEL: Record<TipusRelacioPle, string> = {
  CONTRADIU: "Contradiu",
  COMPLEIX: "Compleix",
  DESENVOLUPA: "Desenvolupa",
  RELACIONAT: "Relacionat",
};

export const GRAVETAT_LABEL: Record<number, string> = { 1: "Baixa", 2: "Mitjana", 3: "Alta" };

// ─── Esquema de l'anàlisi (versió 1) ──────────────────────────────────────────

const str = z.string();
const strN = z.string().nullable();

export const AnalisiDecretIASchema = z.object({
  versio: z.literal(1),
  titol: str,
  numero: strN,
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  ajuntament: strN,
  signant: strN,
  carrec: strN,
  regidoriaArea: strN,
  resum: str,
  categoria: z.enum(CATEGORIA_IDS),
  subcategoria: strN,
  temes: z.array(str),
  etiquetes: z.array(str),
  tipusActe: z.enum(TIPUS_ACTE),
  imports: z.array(z.object({ concepte: str, euros: z.number(), ivaInclos: z.boolean().nullable() })),
  importTotal: z.number().nullable(),
  beneficiaris: z.array(
    z.object({ nom: str, tipus: z.enum(TIPUS_BENEFICIARI), nif: strN, euros: z.number().nullable() })
  ),
  procediment: strN,
  contracteMenor: z.boolean(),
  urgencia: z.boolean(),
  baseLegal: z.array(str),
  terminis: z.array(z.object({ descripcio: str, data: strN })),
  ubicacions: z.array(str),
  fets: z.array(z.object({ tipus: str, descripcio: str, ubicacio: strN, data: strN })),
  afectats: z.array(str),
  impacteCiutada: strN,
  rellevancia: z.number().int().min(1).max(5),
  motiuRellevancia: strN,
  alertes: z.array(
    z.object({ tipus: z.enum(TIPUS_ALERTA), descripcio: str, gravetat: z.number().int().min(1).max(3) })
  ),
  preguntesFiscalitzacio: z.array(str),
  accionsSuggerides: z.array(str),
  connexions: z.array(str),
  /**
   * Creuament amb els plens: acords aprovats i compromisos del municipi que
   * Clio ha preseleccionat com a relacionats (no hi és si el decret és anterior
   * a aquesta funció o si no hi havia res a creuar).
   */
  relacionsPle: z
    .array(
      z.object({
        tipus: z.enum(TIPUS_RELACIO_ORIGEN),
        relacio: z.enum(TIPUS_RELACIO_PLE),
        pleId: strN,
        compromisId: strN,
        /** Text de l'acord o del compromís tal com consta a Clio */
        referencia: str,
        explicacio: str,
        gravetat: z.number().int().min(1).max(3).nullable(),
      })
    )
    .default([]),
});

export type AnalisiDecretIA = z.infer<typeof AnalisiDecretIASchema>;
export type BeneficiariIA = AnalisiDecretIA["beneficiaris"][number];
export type AlertaIA = AnalisiDecretIA["alertes"][number];
export type FetIA = AnalisiDecretIA["fets"][number];

export const IA_ESTATS = ["PENDENT", "PROCESSANT", "COMPLETAT", "ERROR"] as const;
export type IaEstat = (typeof IA_ESTATS)[number];

// ─── Context del municipi (recurrència / fraccionament) ───────────────────────

export interface DecretPrevi {
  numero: string | null;
  data: string; // YYYY-MM-DD
  titol: string;
  importTotal: number | null;
  contracteMenor: boolean | null;
  categoria: string | null;
}

export interface ContextBeneficiari {
  /** NIF o nom pel qual s'ha trobat */
  clau: string;
  decrets: DecretPrevi[];
}

/** NIF/CIF de persona jurídica (lletra inicial) — mai DNI/NIE de persones físiques. */
const CIF_RE = /\b([ABCDEFGHJNPQRSUVW])[- ]?(\d{7})[- ]?([0-9A-J])\b/g;
/** Raó social seguida de forma jurídica */
const EMPRESA_RE =
  /\b([A-ZÀ-Ú0-9][\wÀ-ÿ'’&.,\- ]{2,60}?),?\s+(S\.?\s?L\.?\s?U?\.?|S\.?\s?A\.?\s?U?\.?|S\.?\s?C\.?\s?C\.?\s?L\.?|SLU|SLP|S\.?\s?COOP\.?)(?=[\s,.;)]|$)/g;

/**
 * Candidats a beneficiari (persones jurídiques) trobats al text, abans de
 * cridar el model: serveixen per buscar decrets anteriors del mateix
 * beneficiari i detectar recurrència o fraccionament.
 */
export function candidatsBeneficiari(text: string, max = 5): { nifs: string[]; noms: string[] } {
  const t = (text ?? "").slice(0, 200_000);
  const nifs = new Set<string>();
  for (const m of Array.from(t.matchAll(CIF_RE))) {
    nifs.add(`${m[1]}${m[2]}${m[3]}`.toUpperCase());
    if (nifs.size >= max) break;
  }
  const noms = new Set<string>();
  for (const m of Array.from(t.matchAll(EMPRESA_RE))) {
    const nom = `${m[1].trim().replace(/^(a|de|amb|per|l'|la|el|les|els)\s+/i, "")} ${m[2].replace(/\s+/g, "")}`.replace(/\s+/g, " ").trim();
    if (nom.length >= 5 && nom.length <= 80 && !/^(l'empresa|empresa|la mercantil|mercantil)$/i.test(m[1].trim())) noms.add(nom);
    if (noms.size >= 3) break;
  }
  return { nifs: Array.from(nifs), noms: Array.from(noms) };
}

// ─── Prompt ───────────────────────────────────────────────────────────────────

/** Instruccions sobre relacionsPle (prompt de sistema de l'anàlisi i del creuament). */
export const REGLES_RELACIONS_PLE = `RELACIONS AMB EL PLE ("relacionsPle"): Clio et passa acords del ple i compromisos del govern PRESELECCIONATS per similitud, amb una referència [A1], [C1]... Afegeix-hi una entrada NOMÉS si el decret hi té una relació REAL i concreta (mateix objecte, projecte, servei, import o lloc), mai per una semblança temàtica genèrica. Si cap no hi té relació, "relacionsPle": [].
   - "ref": la referència exacta del candidat ("A3", "C1"); no n'inventis.
   - "relacio": DESENVOLUPA (el decret executa o tramita una part de l'acord/compromís) | COMPLEIX (el decret el compleix del tot) | CONTRADIU (el decret va en contra del que el ple va acordar o del compromís) | RELACIONAT (mateix assumpte, sense executar-lo ni contradir-lo).
   - "explicacio": 1-2 frases concretes citant què diu el decret i què deia l'acord/compromís. CONTRADIU exigeix un raonament explícit (què acordà el ple i en què el decret se n'aparta); si no el pots justificar amb el text, no és CONTRADIU.
   - "gravetat": només per a CONTRADIU (1 baixa, 2 mitjana, 3 alta); altrament null.
   - Per a cada CONTRADIU afegeix també una alerta {"tipus": "CONTRADIU_ACORD_PLE", ...} amb la mateixa gravetat.`;

export const SYSTEM_ANALISI = `Ets un analista expert en administració local catalana que fiscalitza decrets d'alcaldia per a regidors i assessors de l'oposició. Llegeixes el decret SENCER i n'extreus una fitxa estructurada, rigorosa i en CATALÀ.

Respon ÚNICAMENT amb un objecte JSON vàlid (sense markdown ni text fora del JSON) amb aquests camps:
{
  "titol": "títol descriptiu i concís del que resol (màx. 160 caràcters)",
  "numero": "número o referència del decret (p. ex. '2026/245') o null",
  "data": "data de signatura en format YYYY-MM-DD o null (vegeu DATES)",
  "ajuntament": "nom de l'ajuntament o null",
  "signant": "nom de qui signa (alcalde/ssa o regidor/a delegat/da) o null",
  "carrec": "càrrec de qui signa o null",
  "regidoriaArea": "regidoria o àrea que el promou o null",
  "resum": "2-4 frases: què es decideix, a favor de qui, per quin import i amb quina justificació",
  "categoria": "una de: ${CATEGORIES_DECRET.map((c) => c.id).join(" | ")}",
  "subcategoria": "concreció breu (p. ex. 'festa major', 'enllumenat públic') o null",
  "temes": ["fins a 6 temes en minúscules"],
  "etiquetes": ["fins a 8 etiquetes factuals"],
  "tipusActe": "${TIPUS_ACTE.join(" | ")}",
  "imports": [{ "concepte": "...", "euros": 1234.56, "ivaInclos": true | false | null }],
  "importTotal": 1234.56 o null,
  "beneficiaris": [{ "nom": "...", "tipus": "EMPRESA | ENTITAT | PERSONA_FISICA | ADMINISTRACIO", "nif": "només persones jurídiques, si consta" o null, "euros": 1234.56 o null }],
  "procediment": "contracte menor | negociat sense publicitat | obert | obert simplificat | concurrència competitiva | concessió directa | ... o null",
  "contracteMenor": true | false,
  "urgencia": true | false,
  "baseLegal": ["normes i articles invocats"],
  "terminis": [{ "descripcio": "...", "data": "YYYY-MM-DD" o null }],
  "ubicacions": ["carrers, barris, equipaments esmentats"],
  "fets": [{ "tipus": "furt | robatori amb violència | robatori amb força | ocupació | incivisme | accident | agressió | baralla | venda ambulant | soroll | abocament | ...", "descripcio": "...", "ubicacio": "..." o null, "data": "YYYY-MM-DD" o null }],
  "afectats": ["col·lectius afectats (veïns d'un barri, comerciants, gent gran...)"],
  "impacteCiutada": "impacte concret per a la ciutadania o null",
  "rellevancia": 1-5,
  "motiuRellevancia": "per què aquesta rellevància",
  "alertes": [{ "tipus": "${TIPUS_ALERTA.join(" | ")}", "descripcio": "...", "gravetat": 1-3 }],
  "preguntesFiscalitzacio": ["preguntes concretes que un regidor de l'oposició podria fer al ple o a la comissió informativa"],
  "accionsSuggerides": ["accions concretes: demanar l'expedient, registrar una pregunta, contrastar amb el pressupost..."],
  "connexions": ["altres decrets, expedients, contractes o projectes esmentats"],
  "relacionsPle": [{ "ref": "A1 | C1 ...", "relacio": "${TIPUS_RELACIO_PLE.join(" | ")}", "explicacio": "...", "gravetat": 1-3 o null }]
}

CATEGORIES:
${CATEGORIES_DECRET.map((c) => `- ${c.id}: ${c.desc}`).join("\n")}

REGLES ESTRICTES:
1. NO inventis res. Tot ha de sortir del text. Si un camp no hi consta: null, false o [].
2. PRIVACITAT: MAI no escriguis el nom ni el DNI/NIE de persones físiques particulars (veïns, sancionats, sol·licitants, treballadors). Fes servir "Persona física" com a nom i nif null. Sí que pots citar càrrecs públics que signen o informen, i empreses/entitats.
3. Imports en euros com a NÚMERO (14900.5, no "14.900,50 €"). importTotal = import principal del decret (IVA inclòs si consta).
4. "fets" només per a fets concrets descrits (incidents, infraccions, sinistres): base de les estadístiques de seguretat i convivència.
5. Rellevància política: 1 = tràmit rutinari (padró, liquidacions ordinàries); 2 = gestió habitual; 3 = interès local (import notable, afecta un barri); 4 = alt (contractació important, polèmica possible, indicis d'irregularitat); 5 = màxim (irregularitat greu o gran impacte).
6. ALERTES (només amb indicis al text o al context del municipi):
   - FRACCIONAMENT: contractes menors al mateix adjudicatari amb objecte similar que, sumats en 12 mesos, superen 15.000 € (serveis/subministraments) o 40.000 € (obres) sense IVA.
   - ADJUDICATARI_RECURRENT: el mateix beneficiari apareix sovint als decrets anteriors facilitats.
   - IMPORT_ELEVAT: import alt per a l'objecte o el municipi.
   - URGENCIA_INJUSTIFICADA: tramitació d'urgència o d'emergència sense motivació suficient.
   - MANCA_MOTIVACIO: falten informes tècnics, justificació de la necessitat o de l'elecció.
   - POSSIBLE_CONFLICTE_INTERESSOS, TERMINI_IMMINENT (terminis de recurs o d'execució propers), CONTRADIU_ACORD_PLE, ALTRE.
   Gravetat: 1 baixa, 2 mitjana, 3 alta.
7. Preguntes de fiscalització: 2-5, concretes i verificables (no retòriques). Accions: 1-4.
8. Tot en català, to neutre i factual.
9. ${REGLES_RELACIONS_PLE}
10. DATES: el text és d'una administració catalana i TOTES les dates numèriques estan en format europeu DIA/MES/ANY (DD/MM/AAAA), MAI en format americà MM/DD. «Data: 10/06/2026» és el 10 de juny de 2026 → "2026-06-10" (no "2026-10-06"). Aplica-ho a "data", "terminis" i "fets". La "data" és la de signatura del decret (sovint al peu: «Data: DD/MM/AAAA» o la data de la signatura electrònica), no la de la proposta, la d'un acord anterior ni la d'una norma citada. Si hi ha "Data detectada", fes-la servir llevat que el text digui clarament una altra cosa.

EXEMPLE COMPACTE de resposta (format, no contingut):
{"titol":"Adjudicació del servei de so de la Festa Major 2026","numero":"2026/245","data":"2026-07-03","ajuntament":"Ajuntament de Vilanova","signant":"Maria Puig","carrec":"Alcaldessa","regidoriaArea":"Cultura","resum":"Adjudica el contracte menor de so i il·luminació de la Festa Major a Sons del Vallès SL per 14.900 € IVA inclòs, d'acord amb l'informe tècnic.","categoria":"CONTRACTACIO","subcategoria":"festa major","temes":["festa major","contractació menor"],"etiquetes":["so","il·luminació"],"tipusActe":"ADJUDICACIO","imports":[{"concepte":"Servei de so i il·luminació","euros":14900,"ivaInclos":true}],"importTotal":14900,"beneficiaris":[{"nom":"Sons del Vallès SL","tipus":"EMPRESA","nif":"B12345678","euros":14900}],"procediment":"contracte menor","contracteMenor":true,"urgencia":false,"baseLegal":["art. 118 LCSP"],"terminis":[],"ubicacions":[],"fets":[],"afectats":["veïns"],"impacteCiutada":null,"rellevancia":3,"motiuRellevancia":"Import proper al límit del contracte menor","alertes":[],"preguntesFiscalitzacio":["Quantes ofertes es van demanar?"],"accionsSuggerides":["Demanar l'expedient"],"connexions":[],"relacionsPle":[]}
(Si un candidat hi té relació real: "relacionsPle":[{"ref":"A2","relacio":"DESENVOLUPA","explicacio":"Executa part del pressupost de la Festa Major que el ple va aprovar el maig.","gravetat":null}])`;

function fmtEur(n: number | null | undefined): string {
  return n == null ? "s/i" : `${n.toLocaleString("ca-ES", { maximumFractionDigits: 2 })} €`;
}

export interface EntradaPromptAnalisi {
  titol: string;
  numero: string | null;
  data: Date | string | null;
  ajuntament: string | null;
  fitxerNom: string | null;
  contingut: string;
}

/** "2026-06-10 (10/06/2026)": la data ISO i com apareix al text (DD/MM/AAAA). */
function dataAmbFormat(v: Date | string): string {
  const iso = typeof v === "string" ? v.slice(0, 10) : v.toISOString().slice(0, 10);
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${iso} (${d}/${m}/${y} al text)` : iso;
}

/** Missatge d'usuari: context del municipi (recurrència) + text íntegre del decret. */
export function construirPromptAnalisi(
  d: EntradaPromptAnalisi,
  context: { municipi: string; beneficiaris: ContextBeneficiari[]; /** Bloc d'acords i compromisos candidats (blocCandidatsPle) */ candidatsPle?: string },
  maxChars = 160_000
): string {
  const text = (d.contingut ?? "").trim();
  const retallat = text.length > maxChars;
  const parts: string[] = [];
  parts.push(`MUNICIPI: ${context.municipi}`);
  const meta = [
    d.numero && `Número detectat: ${d.numero}`,
    d.data && `Data detectada: ${dataAmbFormat(d.data)}`,
    d.fitxerNom && `Fitxer: ${d.fitxerNom}`,
  ].filter(Boolean);
  if (meta.length) parts.push(meta.join(" · "));

  const ctx = context.beneficiaris.filter((b) => b.decrets.length > 0);
  if (ctx.length) {
    parts.push("\nCONTEXT — DECRETS ANTERIORS DEL MATEIX MUNICIPI QUE ESMENTEN ELS POSSIBLES BENEFICIARIS (per detectar recurrència o fraccionament):");
    for (const b of ctx) {
      const total = b.decrets.reduce((s, x) => s + (x.importTotal ?? 0), 0);
      const menors = b.decrets.filter((x) => x.contracteMenor).length;
      parts.push(`• ${b.clau}: ${b.decrets.length} decrets anteriors (${menors} contractes menors), ${fmtEur(total)} en total`);
      for (const x of b.decrets.slice(0, 20)) {
        parts.push(
          `  - ${x.data}${x.numero ? ` · ${x.numero}` : ""} · ${x.titol.slice(0, 140)} · ${fmtEur(x.importTotal)}${x.contracteMenor ? " · contracte menor" : ""}`
        );
      }
    }
  } else {
    parts.push("\nCONTEXT: no hi ha decrets anteriors coneguts dels possibles beneficiaris.");
  }
  parts.push(`\n${context.candidatsPle ?? 'ACORDS DEL PLE I COMPROMISOS CANDIDATS: no n\'hi ha ("relacionsPle": []).'}`);

  parts.push(`\nTEXT ÍNTEGRE DEL DECRET${retallat ? ` (retallat a ${maxChars} caràcters de ${text.length})` : ""}:\n"""\n${retallat ? text.slice(0, maxChars) : text}\n"""`);
  parts.push("\nRetorna només l'objecte JSON.");
  return parts.join("\n");
}

// ─── Reparació del JSON ───────────────────────────────────────────────────────

/** Tanca strings i claudàtors oberts d'un JSON tallat. */
function tancarJson(s: string): string {
  const pila: string[] = [];
  let dinsString = false;
  let escapat = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (dinsString) {
      if (escapat) escapat = false;
      else if (c === "\\") escapat = true;
      else if (c === '"') dinsString = false;
      continue;
    }
    if (c === '"') dinsString = true;
    else if (c === "{") pila.push("}");
    else if (c === "[") pila.push("]");
    else if ((c === "}" || c === "]") && pila.length) pila.pop();
  }
  let out = s;
  if (dinsString) out += '"';
  out = out.replace(/[,:\s]+$/, "");
  return out + pila.reverse().join("");
}

function sensaComesFinals(s: string): string {
  return s.replace(/,\s*([}\]])/g, "$1");
}

function provaParse(s: string): unknown | undefined {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

/**
 * Extreu i repara un objecte JSON de la resposta del model: treu <think> i
 * tanques ```json, comes finals, cometes tipogràfiques i, si la resposta és
 * tallada (max_tokens), descarta l'últim element incomplet i tanca l'estructura.
 * Retorna null si no s'hi troba cap objecte.
 */
export function repararJson(raw: string): Record<string, unknown> | null {
  if (!raw) return null;
  let s = raw.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const ti = s.indexOf("</think>");
  if (ti >= 0) s = s.slice(ti + 8);
  s = s.replace(/```(?:json)?/gi, "").trim();
  const inici = s.indexOf("{");
  if (inici < 0) return null;
  s = s.slice(inici);

  // Primer tal qual; després amb cometes tipogràfiques fent de delimitadors
  const variants = [s];
  if (/[“”]/.test(s)) variants.push(s.replace(/[“”]/g, '"'));
  for (const v0 of variants) {
    const fi = v0.lastIndexOf("}");
    for (const c of fi >= 0 ? [v0.slice(0, fi + 1), v0] : [v0]) {
      const v = provaParse(c) ?? provaParse(sensaComesFinals(c));
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    }
  }

  // Resposta tallada: es va escurçant fins a l'última coma i es tanca
  let cand = s;
  for (let i = 0; i < 400 && cand.length > 1; i++) {
    const v = provaParse(sensaComesFinals(tancarJson(cand)));
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    const coma = cand.lastIndexOf(",");
    if (coma <= 0) break;
    cand = cand.slice(0, coma);
  }
  return null;
}

// ─── Normalització ────────────────────────────────────────────────────────────

export function normalitzaText(s: string | null | undefined): string {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/l·l/g, "ll")
    .replace(/\s+/g, " ")
    .trim();
}

function txt(v: unknown, max = 500): string | null {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  if (!t || /^(null|n\/a|none|-|no consta|desconegut)$/i.test(t)) return null;
  return t.slice(0, max);
}

function llista(v: unknown, max: number, maxLen = 200): string[] {
  if (!Array.isArray(v)) {
    const t = txt(v, maxLen);
    return t ? [t] : [];
  }
  const out: string[] = [];
  const vist = new Set<string>();
  for (const x of v) {
    const t = txt(x, maxLen);
    if (!t) continue;
    const k = normalitzaText(t);
    if (vist.has(k)) continue;
    vist.add(k);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

function bool(v: unknown): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") return /^(true|sí|si|yes|1)$/i.test(v.trim());
  return v === 1;
}

function boolN(v: unknown): boolean | null {
  if (v == null || v === "") return null;
  return bool(v);
}

/**
 * Converteix un import a número: 14900.5, "14.900,50 €", "14,900.50", "45.000€",
 * "1.234" (milers), "12,5" (decimals). null si no és un import vàlid.
 */
export function parseEuros(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 && v < 1e11 ? Math.round(v * 100) / 100 : null;
  if (typeof v !== "string") return null;
  let s = v.replace(/[^\d.,-]/g, "");
  if (!/\d/.test(s)) return null;
  s = s.replace(/^-+/, "");
  const coma = s.lastIndexOf(",");
  const punt = s.lastIndexOf(".");
  if (coma >= 0 && punt >= 0) {
    // El darrer separador és el decimal
    if (coma > punt) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (coma >= 0) {
    const dec = s.length - coma - 1;
    s = (s.match(/,/g) ?? []).length === 1 && dec > 0 && dec <= 2 ? s.replace(",", ".") : s.replace(/,/g, "");
  } else if (punt >= 0) {
    const grups = s.split(".");
    const totsMilers = grups.length > 1 && grups.slice(1).every((g) => g.length === 3);
    if (totsMilers) s = grups.join("");
    else if (grups.length > 2) s = grups.slice(0, -1).join("") + "." + grups[grups.length - 1];
  }
  const n = parseFloat(s);
  return Number.isFinite(n) && n >= 0 && n < 1e11 ? Math.round(n * 100) / 100 : null;
}

function dataIso(v: unknown): string | null {
  const t = txt(v, 40);
  if (!t) return null;
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) {
    const e = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    if (e) m = [e[0], e[3], e[2], e[1]] as unknown as RegExpMatchArray;
  }
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (y < 1990 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function enumVal<T extends string>(v: unknown, valors: readonly T[], defecte: T): T {
  if (typeof v !== "string") return defecte;
  const k = normalitzaText(v).toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
  return (valors as readonly string[]).includes(k) ? (k as T) : defecte;
}

/** Mapa d'etiquetes i sinònims → categoria (el model a vegades torna l'etiqueta). */
const CAT_SINONIMS: Array<[RegExp, CategoriaDecret]> = [
  [/contract/, "CONTRACTACIO"],
  [/subvenc|ajut/, "SUBVENCIONS"],
  [/personal|rrhh|recursos humans/, "PERSONAL"],
  [/urban|llicencia d.obr/, "URBANISME_LLICENCIES"],
  [/activitat|comerc/, "ACTIVITATS_COMERC"],
  [/seguretat|policia|civisme/, "SEGURETAT_CIUTADANA"],
  [/sanci/, "SANCIONS"],
  [/hisenda|tribut|impost|taxa/, "HISENDA_TRIBUTS"],
  [/pressupost/, "PRESSUPOST_MODIFICACIO"],
  [/patrimoni/, "PATRIMONI"],
  [/social/, "SERVEIS_SOCIALS"],
  [/habitatge/, "HABITATGE"],
  [/medi ambient|residu/, "MEDI_AMBIENT_RESIDUS"],
  [/mobilitat|transit/, "MOBILITAT_TRANSIT"],
  [/via publica|obres/, "VIA_PUBLICA_OBRES"],
  [/organitzaci|delegaci/, "ORGANITZACIO_DELEGACIONS"],
  [/padro|estadistic/, "PADRO_ESTADISTICA"],
  [/educaci|escol/, "EDUCACIO"],
  [/cultur|esport|festa|festes/, "CULTURA_ESPORTS_FESTES"],
  [/salut/, "SALUT_PUBLICA"],
  [/responsabilitat patrimonial/, "RESPONSABILITAT_PATRIMONIAL"],
  [/judicial|recurs|contencios/, "JUDICIAL_RECURSOS"],
];

export function normalitzaCategoria(v: unknown): CategoriaDecret {
  if (typeof v !== "string" || !v.trim()) return "ALTRES";
  const directe = enumVal(v, CATEGORIA_IDS, "ALTRES");
  if (directe !== "ALTRES" || /^altres$/i.test(v.trim())) return directe;
  const n = normalitzaText(v).replace(/_/g, " ");
  const perEtiqueta = CATEGORIES_DECRET.find((c) => normalitzaText(c.label) === n);
  if (perEtiqueta) return perEtiqueta.id;
  for (const [re, id] of CAT_SINONIMS) if (re.test(n)) return id;
  return "ALTRES";
}

const DNI_RE = /^[XYZ]?\d{7,8}[A-Z]$/i;
const CIF_UNIC_RE = /^[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]$/i;

function normalitzaBeneficiari(v: unknown): BeneficiariIA | null {
  if (!v || typeof v !== "object") {
    const nom = txt(v, 160);
    return nom ? { nom, tipus: "EMPRESA", nif: null, euros: null } : null;
  }
  const o = v as Record<string, unknown>;
  const nifRaw = txt(o.nif, 20)?.replace(/[\s.-]/g, "").toUpperCase() ?? null;
  let tipus = enumVal(o.tipus, TIPUS_BENEFICIARI, "EMPRESA");
  if (typeof o.tipus !== "string" && nifRaw && DNI_RE.test(nifRaw)) tipus = "PERSONA_FISICA";
  if (nifRaw && DNI_RE.test(nifRaw) && !CIF_UNIC_RE.test(nifRaw)) tipus = "PERSONA_FISICA";
  const euros = parseEuros(o.euros);
  if (tipus === "PERSONA_FISICA") {
    // Privacitat: mai noms ni DNI de particulars
    return { nom: "Persona física", tipus, nif: null, euros };
  }
  const nom = txt(o.nom, 160);
  if (!nom) return null;
  return { nom, tipus, nif: nifRaw && CIF_UNIC_RE.test(nifRaw) ? nifRaw : null, euros };
}

function clampInt(v: unknown, min: number, max: number, defecte: number): number {
  const n = typeof v === "number" ? v : parseInt(String(v ?? ""), 10);
  if (!Number.isFinite(n)) return defecte;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Converteix la sortida (ja parsejada) del model a una AnalisiDecretIA vàlida. */
export function normalitzarAnalisi(raw: unknown, fallback: { titol: string; resum?: string | null } = { titol: "Decret" }): AnalisiDecretIA {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  const imports = (Array.isArray(o.imports) ? o.imports : [])
    .map((x) => {
      if (!x || typeof x !== "object") {
        const e = parseEuros(x);
        return e != null ? { concepte: "Import", euros: e, ivaInclos: null } : null;
      }
      const r = x as Record<string, unknown>;
      const euros = parseEuros(r.euros ?? r.import ?? r.import_euros);
      if (euros == null) return null;
      return { concepte: txt(r.concepte, 200) ?? "Import", euros, ivaInclos: boolN(r.ivaInclos) };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .slice(0, 20);

  // Persones físiques agrupades: no es repeteix "Persona física" n vegades
  const beneficiaris: BeneficiariIA[] = [];
  for (const b of (Array.isArray(o.beneficiaris) ? o.beneficiaris : []).map(normalitzaBeneficiari)) {
    if (!b) continue;
    const dup = beneficiaris.find((x) => (b.nif && x.nif === b.nif) || normalitzaText(x.nom) === normalitzaText(b.nom));
    if (dup) {
      if (b.euros != null) dup.euros = (dup.euros ?? 0) + b.euros;
      continue;
    }
    beneficiaris.push(b);
    if (beneficiaris.length >= 30) break;
  }

  let importTotal = parseEuros(o.importTotal);
  if (importTotal == null && imports.length) importTotal = Math.round(imports.reduce((s, x) => s + x.euros, 0) * 100) / 100;

  const procediment = txt(o.procediment, 120);
  const contracteMenor = bool(o.contracteMenor) || (!!procediment && /contracte menor/i.test(procediment));

  const fets = (Array.isArray(o.fets) ? o.fets : [])
    .map((x) => {
      if (!x || typeof x !== "object") return null;
      const r = x as Record<string, unknown>;
      const tipus = txt(r.tipus, 60);
      if (!tipus) return null;
      return {
        tipus: tipus.toLowerCase(),
        descripcio: txt(r.descripcio, 400) ?? tipus,
        ubicacio: txt(r.ubicacio, 160),
        data: dataIso(r.data),
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .slice(0, 30);

  const alertes = (Array.isArray(o.alertes) ? o.alertes : [])
    .map((x) => {
      if (!x || typeof x !== "object") return null;
      const r = x as Record<string, unknown>;
      const descripcio = txt(r.descripcio, 500);
      if (!descripcio) return null;
      return { tipus: enumVal(r.tipus, TIPUS_ALERTA, "ALTRE"), descripcio, gravetat: clampInt(r.gravetat, 1, 3, 1) };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .slice(0, 12);

  const terminis = (Array.isArray(o.terminis) ? o.terminis : [])
    .map((x) => {
      if (typeof x === "string") return txt(x, 300) ? { descripcio: txt(x, 300)!, data: null } : null;
      if (!x || typeof x !== "object") return null;
      const r = x as Record<string, unknown>;
      const descripcio = txt(r.descripcio, 300);
      return descripcio ? { descripcio, data: dataIso(r.data) } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .slice(0, 12);

  const out: AnalisiDecretIA = {
    versio: 1,
    titol: txt(o.titol, 200) ?? txt(o.titolPrincipal, 200) ?? fallback.titol.slice(0, 200),
    numero: txt(o.numero, 60),
    data: dataIso(o.data),
    ajuntament: txt(o.ajuntament, 120),
    signant: txt(o.signant, 120) ?? txt(o.alcalde, 120),
    carrec: txt(o.carrec, 120),
    regidoriaArea: txt(o.regidoriaArea, 120),
    resum: txt(o.resum, 1500) ?? fallback.resum ?? "",
    categoria: normalitzaCategoria(o.categoria),
    subcategoria: txt(o.subcategoria, 80),
    temes: llista(o.temes ?? o.temesPrincipals, 6, 60).map((t) => t.toLowerCase()),
    etiquetes: llista(o.etiquetes ?? o.tags, 8, 60),
    tipusActe: enumVal(o.tipusActe, TIPUS_ACTE, "ALTRE"),
    imports,
    importTotal,
    beneficiaris,
    procediment,
    contracteMenor,
    urgencia: bool(o.urgencia),
    baseLegal: llista(o.baseLegal, 10, 200),
    terminis,
    ubicacions: llista(o.ubicacions, 15, 120),
    fets,
    afectats: llista(o.afectats, 10, 120),
    impacteCiutada: txt(o.impacteCiutada, 600),
    rellevancia: clampInt(o.rellevancia, 1, 5, 2),
    motiuRellevancia: txt(o.motiuRellevancia, 500),
    alertes,
    preguntesFiscalitzacio: llista(o.preguntesFiscalitzacio, 8, 400),
    accionsSuggerides: llista(o.accionsSuggerides, 6, 300),
    connexions: llista(o.connexions, 10, 200),
    // Les omple el pipeline (creuament amb els plens): aquí només es validen
    relacionsPle: [],
  };
  return AnalisiDecretIASchema.parse(out);
}

/** Llegeix el camp `ia` de la BD (null si no és una anàlisi vàlida). */
export function llegirAnalisi(v: unknown): AnalisiDecretIA | null {
  if (!v || typeof v !== "object") return null;
  const r = AnalisiDecretIASchema.safeParse(v);
  return r.success ? r.data : null;
}

// ─── Derivats per a la BD ─────────────────────────────────────────────────────

export function fmtEuros(n: number | null | undefined, decimals = 0): string {
  if (n == null) return "—";
  return `${n.toLocaleString("ca-ES", { maximumFractionDigits: decimals, minimumFractionDigits: decimals })} €`;
}

/** `estructura` compatible amb el processament antic (process-ai) i la fitxa del decret. */
export function estructuraLegacy(a: AnalisiDecretIA): Record<string, unknown> {
  const adjudicatari = a.beneficiaris.find((b) => b.tipus !== "PERSONA_FISICA")?.nom ?? (a.beneficiaris.length ? "Persona física" : null);
  return {
    ajuntament: a.ajuntament,
    alcalde: a.signant,
    numero: a.numero,
    data: a.data,
    titolPrincipal: a.titol,
    resum: a.resum,
    importEconomic: a.importTotal != null ? fmtEuros(a.importTotal, 2) : null,
    adjudicatari,
    basaLegal: a.baseLegal.length ? a.baseLegal.join("; ") : null,
    temesPrincipals: a.temes,
    tags: a.etiquetes,
  };
}

/** Text per a l'embedding (model d'embeddings habitual), enriquit amb l'anàlisi. */
export function textEmbeddingDecret(d: {
  titol: string;
  numero?: string | null;
  ajuntament?: string | null;
  alcalde?: string | null;
  resum?: string | null;
  contingut?: string | null;
  temesPrincipals?: string[];
  tags?: string[];
  ia?: unknown;
}): string {
  const a = llegirAnalisi(d.ia);
  if (!a) return buildEmbeddingTextDecret(d);
  const cat = categoriaInfo(a.categoria).label;
  return buildEmbeddingTextDecret({
    ...d,
    temesPrincipals: [cat, ...(a.subcategoria ? [a.subcategoria] : []), ...(d.temesPrincipals ?? a.temes)],
    tags: [
      ...(d.tags ?? []),
      ...a.fets.map((f) => f.tipus),
      ...a.beneficiaris.filter((b) => b.tipus !== "PERSONA_FISICA").map((b) => b.nom),
      ...(a.contracteMenor ? ["contracte menor"] : []),
    ].slice(0, 25),
  });
}

/** Data a partir de l'anàlisi (null si no és vàlida). */
export function dataDeAnalisi(a: AnalisiDecretIA): Date | null {
  if (!a.data) return null;
  const d = new Date(`${a.data}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}
