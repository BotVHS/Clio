/**
 * "Analista del partit" — anàlisi política de decrets d'alcaldia.
 *
 * Per a cada decret:
 *  1. Genera preguntes molt concretes i factuals sobre el decret (contractació,
 *     despesa, favoritismes, incompliments...) des d'una òptica de fiscalització.
 *  2. Per cada pregunta, consulta el nostre propi corpus d'intervencions i
 *     propostes de resolució (via runCercaIAForBot) per veure si ja tenim una
 *     posició pròpia que hi connecti.
 *  3. Valora l'oportunitat política de cada pregunta (ALTA/MITJANA/BAIXA) i
 *     suggereix un angle d'atac concret contra l'alcalde/govern municipal.
 *  4. Sintetitza un veredicte global i un titular suggerit.
 */

import { logger } from "./logger";
import { callLLM, runCercaIAForBot, type CercaIAHit } from "./cerca-ia-core";

// ─── Prompts ──────────────────────────────────────────────────────────────────

const QUESTIONS_PROMPT = `Ets l'Analista Polític d'ALIANÇA CATALANA, especialitzat en fiscalització de l'acció de govern als ajuntaments. Respon ÚNICAMENT amb un array JSON vàlid, sense text addicional ni fences de markdown.

Se't donarà el text d'un decret d'alcaldia. Genera entre 4 i 6 preguntes MOLT CONCRETES i factuals que un militant hauria d'investigar per determinar si aquest decret conté matèria política aprofitable per fiscalitzar públicament l'alcalde o el govern municipal.

Centra les preguntes en aspectes com: import econòmic i si és proporcionat, procediment de contractació i si hi ha hagut concurrència, relació de l'adjudicatari amb l'alcalde o el seu entorn polític, coherència amb promeses electorals o discurs públic previ, urgència/justificació legal invocada, precedents similars, i impacte en veïns/contribuents.

Retorna un array JSON d'objectes:
[
  { "pregunta": "Pregunta concreta i verificable", "categoria": "despesa|contractacio|urbanisme|transparencia|favoritisme|incompliment_normatiu|altres" }
]

INSTRUCCIONS:
- Cada pregunta ha de ser factual i verificable, NO retòrica.
- No inventis dades que no apareguin al text; les preguntes poden anar més enllà del text (per investigar), però han de partir del que hi diu.
- Català únicament.`;

const VEREDICTE_PROMPT = `Ets l'Analista Polític d'ALIANÇA CATALANA. Se't donarà: un resum d'un decret d'alcaldia, una pregunta d'investigació concreta sobre aquest decret, i la posició pròpia del partit relacionada (si n'hi ha) extreta de les nostres intervencions parlamentàries i propostes de resolució.

La teva feina és valorar si aquesta pregunta representa una OPORTUNITAT POLÍTICA per fiscalitzar públicament l'alcalde/govern municipal, connectant-la amb la nostra pròpia trajectòria si és rellevant.

Respon ÚNICAMENT amb un objecte JSON:
{
  "oportunitat": "ALTA" | "MITJANA" | "BAIXA",
  "angleAtac": "1-2 frases concretes i directes: com explotaríem això públicament contra l'alcalde (to combatiu però factual, sense inventar dades)",
  "connexioPropia": "1 frase: com connecta amb la nostra posició pròpia si n'hi ha relació, o null si no n'hi ha"
}

CRITERIS:
- ALTA: hi ha un fet concret i verificable (import elevat, manca de concurrència, relació sospitosa, contradicció flagrant amb promeses) que dona un titular clar.
- MITJANA: hi ha matèria d'interès però requereix més investigació o el fet no és prou contundent per si sol.
- BAIXA: és rutina administrativa sense recorregut polític aparent.
- NO inventis fets. Si no hi ha prou informació, digues-ho i marca BAIXA o MITJANA segons el dubte raonable.
- Català únicament.`;

const SINTESI_PROMPT = `Ets l'Analista Polític d'ALIANÇA CATALANA. Se't donarà un decret d'alcaldia i el resultat de diverses preguntes d'investigació amb la seva valoració d'oportunitat.

Sintetitza un veredicte global. Respon ÚNICAMENT amb un objecte JSON:
{
  "oportunitatGlobal": "ALTA" | "MITJANA" | "BAIXA",
  "titularSuggerit": "Un titular curt i contundent (estil premsa/xarxes) si l'oportunitat és ALTA o MITJANA, o null si és BAIXA",
  "resumExecutiu": "2-3 frases: la conclusió general per a un militant que ha de decidir si val la pena treballar aquest decret públicament"
}

Català únicament.`;

// ─── Tipus ────────────────────────────────────────────────────────────────────

export interface PreguntaGenerada {
  pregunta: string;
  categoria: string;
}

export interface CitaCorpus {
  id: string;
  docType: CercaIAHit["docType"];
  titol: string | null;
  politic: string | null;
  data: number;
}

export interface PreguntaAnalitzada {
  pregunta: string;
  categoria: string;
  /** null si el lector no té accés al corpus de Clio (vegeu analisiSenseCorpus) */
  respostaPartit: string | null;
  cites: CitaCorpus[];
  oportunitat: "ALTA" | "MITJANA" | "BAIXA";
  angleAtac: string;
  connexioPropia: string | null;
}

export interface AnalisiDecret {
  oportunitatGlobal: "ALTA" | "MITJANA" | "BAIXA";
  titularSuggerit: string | null;
  resumExecutiu: string;
  preguntes: PreguntaAnalitzada[];
  generatAt: string;
}

interface DecretInput {
  titol: string;
  numero: string | null;
  ajuntament: string | null;
  alcalde: string | null;
  resum: string | null;
  contingut: string | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function parseJSON<T>(raw: string): T {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  const objMatch = cleaned.match(/\{[\s\S]*\}/);
  const arrMatch = cleaned.match(/\[[\s\S]*\]/);
  const match = cleaned.trim().startsWith("[") ? arrMatch : objMatch || arrMatch;
  if (!match) throw new Error("LLM no ha retornat JSON vàlid");
  return JSON.parse(match[0]);
}

function decretContext(decret: DecretInput): string {
  const parts: string[] = [`Títol: ${decret.titol}`];
  if (decret.numero) parts.push(`Número: ${decret.numero}`);
  if (decret.ajuntament) parts.push(`Ajuntament: ${decret.ajuntament}`);
  if (decret.alcalde) parts.push(`Alcalde/alcaldessa: ${decret.alcalde}`);
  if (decret.resum) parts.push(`Resum: ${decret.resum}`);
  return parts.join("\n");
}

// ─── API pública ──────────────────────────────────────────────────────────────

/** Funció LLM (per defecte, la de Clio; l'espai pot triar-ne una altra: lib/ia-decrets.ts). */
type Llm = (system: string, user: string, maxTokens?: number) => Promise<string>;

export async function generateQuestions(decret: DecretInput, llm: Llm = callLLM): Promise<PreguntaGenerada[]> {
  const contingut = (decret.contingut || "").slice(0, 10000);
  const userMsg = `${decretContext(decret)}\n\nText del decret:\n${contingut}`;
  const raw = await llm(QUESTIONS_PROMPT, userMsg, 1000);
  const parsed = parseJSON<PreguntaGenerada[]>(raw);
  if (!Array.isArray(parsed)) throw new Error("Format de preguntes invàlid");
  return parsed
    .filter((p) => p && typeof p.pregunta === "string" && p.pregunta.trim())
    .slice(0, 6)
    .map((p) => ({ pregunta: p.pregunta.trim(), categoria: typeof p.categoria === "string" ? p.categoria : "altres" }));
}

export async function assessQuestion(
  decret: DecretInput,
  pregunta: PreguntaGenerada,
  llm: Llm = callLLM
): Promise<PreguntaAnalitzada> {
  // 1. Consulta el nostre propi corpus (intervencions + PR) sobre aquesta pregunta concreta
  const cercaResult = await runCercaIAForBot(pregunta.pregunta).catch((e) => {
    logger.warn({ err: String(e) }, "[municipi-analista] Cerca al corpus propi fallida");
    return { hits: [] as CercaIAHit[], answer: "No s'ha pogut consultar el nostre corpus.", mode: "none" };
  });

  // 2. Veredicte d'oportunitat política
  const veredicteMsg = `${decretContext(decret)}\n\nPregunta d'investigació: ${pregunta.pregunta}\n\nLa nostra posició pròpia relacionada (si n'hi ha):\n${cercaResult.answer}`;

  let oportunitat: "ALTA" | "MITJANA" | "BAIXA" = "BAIXA";
  let angleAtac = "No s'ha pogut generar una valoració per a aquesta pregunta.";
  let connexioPropia: string | null = null;

  try {
    const raw = await llm(VEREDICTE_PROMPT, veredicteMsg, 500);
    const parsed = parseJSON<{ oportunitat?: string; angleAtac?: string; connexioPropia?: string | null }>(raw);
    if (parsed.oportunitat === "ALTA" || parsed.oportunitat === "MITJANA" || parsed.oportunitat === "BAIXA") {
      oportunitat = parsed.oportunitat;
    }
    if (typeof parsed.angleAtac === "string" && parsed.angleAtac.trim()) angleAtac = parsed.angleAtac.trim();
    connexioPropia = typeof parsed.connexioPropia === "string" && parsed.connexioPropia.trim() ? parsed.connexioPropia.trim() : null;
  } catch (e) {
    logger.warn({ err: String(e) }, "[municipi-analista] Veredicte fallit");
  }

  return {
    pregunta: pregunta.pregunta,
    categoria: pregunta.categoria,
    respostaPartit: cercaResult.answer,
    cites: cercaResult.hits.slice(0, 5).map((h) => ({ id: h.id, docType: h.docType, titol: h.titol, politic: h.politic, data: h.data })),
    oportunitat,
    angleAtac,
    connexioPropia,
  };
}

export async function synthesize(
  decret: DecretInput,
  preguntes: PreguntaAnalitzada[],
  llm: Llm = callLLM
): Promise<{ oportunitatGlobal: "ALTA" | "MITJANA" | "BAIXA"; titularSuggerit: string | null; resumExecutiu: string }> {
  const fallback = {
    oportunitatGlobal: "BAIXA" as const,
    titularSuggerit: null,
    resumExecutiu: "No s'ha pogut generar la síntesi final.",
  };

  const summary = preguntes
    .map((p, i) => `${i + 1}. [${p.oportunitat}] ${p.pregunta}\n   Angle: ${p.angleAtac}`)
    .join("\n");

  const userMsg = `${decretContext(decret)}\n\nPreguntes analitzades:\n${summary}`;

  try {
    const raw = await llm(SINTESI_PROMPT, userMsg, 500);
    const parsed = parseJSON<{ oportunitatGlobal?: string; titularSuggerit?: string | null; resumExecutiu?: string }>(raw);
    return {
      oportunitatGlobal:
        parsed.oportunitatGlobal === "ALTA" || parsed.oportunitatGlobal === "MITJANA" || parsed.oportunitatGlobal === "BAIXA"
          ? parsed.oportunitatGlobal
          : fallback.oportunitatGlobal,
      titularSuggerit: typeof parsed.titularSuggerit === "string" && parsed.titularSuggerit.trim() ? parsed.titularSuggerit.trim() : null,
      resumExecutiu: typeof parsed.resumExecutiu === "string" && parsed.resumExecutiu.trim() ? parsed.resumExecutiu.trim() : fallback.resumExecutiu,
    };
  } catch (e) {
    logger.warn({ err: String(e) }, "[municipi-analista] Síntesi fallida");
    return fallback;
  }
}
