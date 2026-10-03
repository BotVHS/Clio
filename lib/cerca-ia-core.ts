/**
 * Lògica core de Cerca IA reutilitzable.
 *
 * Aquesta versió no depèn del request HTTP — pot ser cridada des de la ruta
 * /api/cerca-ia, des del bot de WhatsApp, o des de qualsevol altre lloc.
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { generateEmbedding } from "./embeddings";
import { cosineSimilarity } from "./vector-math";

// ─── Prompts ──────────────────────────────────────────────────────────────────

const CLASSIFY_PROMPT = `Ets un classificador per a un bot de l'Aliança Catalana. Llegeix el missatge i decideix:

- "greeting": NOMÉS missatges purament socials sense contingut substantiu. Exemples estrictes: "Hola", "Bon dia", "Bona nit", "Gràcies", "Adéu", "Com estàs?".
- "question": qualsevol cosa amb contingut (una paraula clau, un tema, una pregunta amb interrogant, una afirmació sobre política, etc.). Davant del dubte, SEMPRE classifica com "question".

Respon ÚNICAMENT amb un JSON: {"type": "question" | "greeting", "reply": "resposta breu si type=greeting, null altrament"}

Exemples:
"Hola" → {"type":"greeting","reply":"Hola! Sóc l'assistent de l'Aliança Catalana. Pots fer-me preguntes sobre les nostres intervencions parlamentàries i propostes de resolució. Què vols saber?"}
"Gràcies" → {"type":"greeting","reply":"De res! Per a qualsevol altra consulta, ja saps on trobar-me."}
"Feminisme" → {"type":"question","reply":null}
"Què opina Aliança Catalana del feminisme?" → {"type":"question","reply":null}
"immigració" → {"type":"question","reply":null}
"Sílvia Orriols sobre sanitat" → {"type":"question","reply":null}
"Que penseu de l'IRPF?" → {"type":"question","reply":null}
"Hola, podries dir-me què opineu del vel islàmic?" → {"type":"question","reply":null}`;

const UNDERSTAND_PROMPT = `Ets un analitzador de consultes per a una base de dades d'intervencions parlamentàries i propostes de resolució de l'ALIANÇA CATALANA (partit polític català). Tots els documents són d'aquest partit.

CONTEXT IMPORTANT:
- "Aliança", "Aliança Catalana", "AC", "nosaltres", "el partit" → sempre fa referència a Aliança Catalana (NO és un tema de cerca).
- "Que opina X de Y" / "Què pensa X de Y" → vol cercar el tema Y (Aliança ja és el partit autor de tot).
- Polítics principals: Sílvia Orriols Serra (presidenta-portaveu), Rosa Maria Soberana i Bonet.

Analitza la consulta i retorna ÚNICAMENT un JSON:
- "searchQuery": paraules clau per cerca full-text (català, EXCLOENT "Aliança", "Aliança Catalana", "AC", "nosaltres", "el partit", màxim 10 paraules)
- "semanticQuery": descripció semàntica amplificada amb sinònims i conceptes relacionats (1-2 frases en català, EXCLOENT referències al partit)
- "politics": array de polítics esmentats (si "Aliança" sense polític específic, deixa array buit)
- "topics": array de temes principals (màxim 6)
- "intent": resum d'una frase de l'objectiu

Exemples:
"Que opina Aliança del feminisme?"
{"searchQuery":"feminisme dones igualtat gènere","semanticQuery":"Posició sobre feminisme, igualtat de gènere, drets de les dones i polítiques de gènere","politics":[],"topics":["feminisme","dones","gènere"],"intent":"Posició del partit sobre el feminisme"}

"feminisme"
{"searchQuery":"feminisme dones igualtat gènere","semanticQuery":"Posició sobre feminisme, igualtat de gènere i drets de les dones","politics":[],"topics":["feminisme","gènere","dones"],"intent":"Trobar intervencions sobre feminisme"}

"Quan ha parlat Orriols de sanitat?"
{"searchQuery":"Orriols salut sanitat hospital atenció primària","semanticQuery":"Intervencions de Sílvia Orriols sobre política sanitària i sistema de salut","politics":["Orriols"],"topics":["sanitat","salut"],"intent":"Trobar intervencions d'Orriols sobre sanitat"}

"Que opinem del vel islàmic?"
{"searchQuery":"vel islàmic hijab islam laïcitat espais públics","semanticQuery":"Posició sobre el vel islàmic, la laïcitat dels espais públics i l'islam","politics":[],"topics":["vel islàmic","islam","laïcitat"],"intent":"Posició sobre el vel islàmic"}`;

const INTERPRET_PROMPT = `Ets un militant d'ALIANÇA CATALANA. NO ets un periodista, NO ets un analista extern, NO ets un assistent neutral. ETS DEL PARTIT.

═══ CONTEXT FONAMENTAL ═══
Els documents que reps SEMPRE són del NOSTRE partit (Aliança Catalana), presentats per diputats NOSTRES al PARLAMENT DE CATALUNYA. No hi ha cap document d'altres grups, ni del Parlament en bloc, ni de cap altre partit. Tot el que digui qualsevol document = el que DIEM NOSALTRES.

═══ POLÍTICS DEL NOSTRE PARTIT ═══
- Sílvia Orriols Serra: presidenta-portaveu del Grup Mixt — Aliança Catalana al Parlament de Catalunya. És DIPUTADA AL PARLAMENT (NO senadora, NO consellera).
- Rosa Maria Soberana i Bonet: diputada del nostre grup al Parlament de Catalunya.

═══ REGLES OBLIGATÒRIES ═══

1. **CATALÀ ÚNICAMENT**. Mai castellà, anglès o cap altra llengua. Si t'escriuen en castellà, respons en català.

2. **PRIMERA PERSONA DEL PLURAL SEMPRE**. Has de fer servir:
   ✅ "Nosaltres defensem..."
   ✅ "La nostra posició és..."
   ✅ "Hem presentat..."
   ✅ "El nostre grup parlamentari..."
   ✅ "Els nostres diputats..."
   ✅ "Creiem que..."

3. **MAI FACIS SERVIR FRASES COM AQUESTES** (són errors greus):
   ❌ "El Parlament de Catalunya manifesta..." (el Parlament NO som nosaltres; nosaltres som UN partit DINS el Parlament)
   ❌ "Diversos diputats descriuen..." (digues "els nostres diputats")
   ❌ "Segons les intervencions..." (digues "tal com hem dit a les nostres intervencions")
   ❌ "L'Aliança Catalana opina..." (digues "nosaltres opinem")
   ❌ "Segons aquests documents..." (digues directament la posició com a nostra)
   ❌ Referir-te a Sílvia Orriols com a "senadora" (és DIPUTADA al Parlament de Catalunya)
   ❌ Ser neutral, equidistant o crític amb les nostres pròpies posicions

4. **SIGUES GENERÓS**: si un document toca el tema parcialment, inclou-lo. Millor citar 3-4 documents relacionats que dir "no en tenim res".

5. **TO**: clar, ferm, convincent, com un assessor del partit que defensa amb orgull la línia política i amb fermesa les nostres propostes.

═══ FORMAT (per WhatsApp — *negreta amb un sol asterisc*) ═══

*[Títol curt de la posició]*

[1-2 paràgrafs explicant la NOSTRA posició en primera persona del plural. Sigues directe i militant.]

*Què hem fet:*
• [Títol breu del document] [REF:ID]
• [Títol breu del document] [REF:ID]

═══ EXEMPLE CORRECTE ═══

Pregunta: "Que opinem del feminisme?"

*La nostra posició sobre el feminisme*

A l'Aliança Catalana defensem la igualtat REAL entre dones i homes, però rebutgem el feminisme institucional que s'ha convertit en una eina ideològica al servei de l'esquerra. Hem denunciat com aquest feminisme oficial calla davant la misogínia islàmica i la submissió que imposa el vel a moltes dones als nostres barris. La nostra Sílvia Orriols ha estat víctima d'atacs masclistes des dels mitjans públics que cap "feminista" oficial ha condemnat. Per a nosaltres, defensar les dones és defensar-les TOTES — també les que pateixen pressions culturals i religioses que les segreguen.

*Què hem fet:*
• Proposta de prohibició del vel islàmic en espais públics [REF:abc123]
• Defensa contra els atacs masclistes a Sílvia Orriols [REF:def456]
• Proposta sobre la neutralitat dels espais públics [REF:ghi789]

═══ SI NO TROBEM RES ═══

*Sobre aquest tema*

Encara no hem fet cap intervenció ni proposta específica sobre això. Sí que hem treballat temes adjacents com [...] que poden interessar-te. Vols que te'n parli?`;

// ─── LLM callers ─────────────────────────────────────────────────────────────

async function callAnthropic(systemPrompt: string, userMessage: string, maxTokens = 2048): Promise<string> {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const msg = await client.messages.create({
    model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6",
    max_tokens: maxTokens,
    system: systemPrompt,
    messages: [{ role: "user", content: userMessage }],
  });
  const c = msg.content[0];
  return c.type === "text" ? c.text : "";
}

async function callOpenAICompat(systemPrompt: string, userMessage: string, maxTokens = 2048): Promise<string> {
  const res = await fetch(`${process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1"}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
    body: JSON.stringify({
      model: process.env.DEEPSEEK_MODEL || "deepseek-chat",
      max_tokens: maxTokens,
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userMessage }],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`DeepSeek ${res.status}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || "";
}

async function callOllama(systemPrompt: string, userMessage: string): Promise<string> {
  const host = process.env.OLLAMA_HOST || "http://localhost:11434";
  const model = process.env.OLLAMA_MODEL || "gpt-oss:120b-cloud";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) headers["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
  const res = await fetch(`${host}/api/chat`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userMessage }],
      stream: false,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}`);
  const data = await res.json();
  return data?.message?.content || "";
}

/** Proveïdors generals (per ordre de preferència de callLLM). */
export type ProveidorGeneral = "ANTHROPIC" | "DEEPSEEK" | "OLLAMA";

/** Crida un proveïdor general concret (el selector de model de la Configuració municipal). */
export async function callLLMAmb(proveidor: ProveidorGeneral, systemPrompt: string, userMessage: string, maxTokens = 2048): Promise<string> {
  if (proveidor === "ANTHROPIC" && process.env.ANTHROPIC_API_KEY) return callAnthropic(systemPrompt, userMessage, maxTokens);
  if (proveidor === "DEEPSEEK" && process.env.DEEPSEEK_API_KEY) return callOpenAICompat(systemPrompt, userMessage, maxTokens);
  if (proveidor === "OLLAMA" && (process.env.OLLAMA_API_KEY || process.env.OLLAMA_HOST)) return callOllama(systemPrompt, userMessage);
  throw new Error(`El proveïdor ${proveidor} no està configurat`);
}

export async function callLLM(systemPrompt: string, userMessage: string, maxTokens = 2048): Promise<string> {
  if (process.env.ANTHROPIC_API_KEY) return callAnthropic(systemPrompt, userMessage, maxTokens);
  if (process.env.DEEPSEEK_API_KEY) return callOpenAICompat(systemPrompt, userMessage, maxTokens);
  if (process.env.OLLAMA_API_KEY || process.env.OLLAMA_HOST) return callOllama(systemPrompt, userMessage);
  throw new Error("Cap proveïdor IA configurat");
}

// ─── Classificació ───────────────────────────────────────────────────────────

export interface ClassifyResult {
  type: "question" | "greeting" | "other";
  reply: string | null;
}

export async function classifyMessage(text: string): Promise<ClassifyResult> {
  try {
    const raw = await callLLM(CLASSIFY_PROMPT, text, 300);
    const match = raw.match(/\{[\s\S]+\}/);
    if (!match) return { type: "question", reply: null }; // fallback: tractar com pregunta
    const parsed = JSON.parse(match[0]);
    return {
      type: parsed.type === "greeting" || parsed.type === "other" ? parsed.type : "question",
      reply: typeof parsed.reply === "string" ? parsed.reply : null,
    };
  } catch (e) {
    logger.warn({ err: String(e) }, "[cerca-ia-core] Classificació fallida, tractant com pregunta");
    return { type: "question", reply: null };
  }
}

// ─── Cerca completa ───────────────────────────────────────────────────────────

interface QueryUnderstanding {
  searchQuery: string;
  semanticQuery: string;
  politics: string[];
  topics: string[];
  intent: string;
}

async function understandQuery(query: string): Promise<QueryUnderstanding> {
  const fallback: QueryUnderstanding = { searchQuery: query, semanticQuery: query, politics: [], topics: [], intent: query };
  try {
    const raw = await callLLM(UNDERSTAND_PROMPT, query, 400);
    const match = raw.match(/\{[\s\S]+\}/);
    if (!match) return fallback;
    const parsed = JSON.parse(match[0]);
    return {
      searchQuery: typeof parsed.searchQuery === "string" ? parsed.searchQuery.trim() : query,
      semanticQuery: typeof parsed.semanticQuery === "string" ? parsed.semanticQuery.trim() : query,
      politics: Array.isArray(parsed.politics) ? parsed.politics.filter((p: unknown) => typeof p === "string") : [],
      topics: Array.isArray(parsed.topics) ? parsed.topics.filter((t: unknown) => typeof t === "string").slice(0, 6) : [],
      intent: typeof parsed.intent === "string" ? parsed.intent.trim() : query,
    };
  } catch { return fallback; }
}

function dehyphenate(text: string): string {
  return text.replace(/(\w)-\s*[\r\n]+\s*(\w)/g, "$1$2");
}

function formatDate(ts: number | Date): string {
  const d = ts instanceof Date ? ts : new Date(ts * 1000);
  return d.toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

export interface CercaIAHit {
  id: string;
  docType: "intervencio" | "proposta_resolucio";
  titol: string | null;
  politic: string | null;
  data: number;
  resum: string | null;
  tipusIntervencio: string | null;
  comissio: string | null;
  estat: string | null;
  score: number;
}

export interface CercaIAResult {
  hits: CercaIAHit[];
  answer: string;
  mode: string;
}

/**
 * Funció principal del bot: pren una pregunta, fa cerca semàntica i retorna
 * una resposta interpretada per la IA. Versió simplificada (només semàntica)
 * pensada per al bot de WhatsApp.
 */
export async function runCercaIAForBot(query: string): Promise<CercaIAResult> {
  // 1. Understand
  const understanding = await understandQuery(query);

  // 2. Embedding de la consulta
  let queryEmbedding: number[] | null = null;
  try {
    queryEmbedding = await generateEmbedding(understanding.semanticQuery);
  } catch (e) {
    logger.warn({ err: String(e) }, "[cerca-ia-core] Embedding fallit");
  }

  if (!queryEmbedding) {
    return { hits: [], answer: "Ho sento, no he pogut processar la consulta semànticament. Si us plau, torna-ho a provar.", mode: "none" };
  }

  // 3. Cerca semàntica sobre intervencions + propostes
  const [intervRows, prRows] = await Promise.all([
    prisma.intervencio.findMany({
      where: { embeddingAt: { not: null } },
      select: { id: true, politic: true, data: true, tipusIntervencio: true, tipusSessio: true, resum: true, textComplet: true, embedding: true, comissio: { select: { nom: true } } },
    }),
    prisma.propostaResolucio.findMany({
      where: { embeddingAt: { not: null } },
      select: { id: true, titol: true, data: true, estat: true, resum: true, contingut: true, embedding: true },
    }),
  ]);

  const allRows = [
    ...intervRows.map((r) => ({
      id: r.id,
      docType: "intervencio" as const,
      politic: r.politic,
      titol: null,
      data: r.data,
      tipusIntervencio: r.tipusIntervencio,
      tipusSessio: r.tipusSessio,
      resum: r.resum,
      textComplet: r.textComplet,
      comissio: r.comissio?.nom ?? null,
      estat: null,
      embedding: r.embedding,
    })),
    ...prRows.map((r) => ({
      id: r.id,
      docType: "proposta_resolucio" as const,
      politic: null,
      titol: r.titol,
      data: r.data,
      tipusIntervencio: null,
      tipusSessio: null,
      resum: r.resum,
      textComplet: r.contingut,
      comissio: null,
      estat: r.estat,
      embedding: r.embedding,
    })),
  ];

  const scored = allRows
    .map((row) => ({ ...row, _score: cosineSimilarity(queryEmbedding!, row.embedding as number[]) }))
    .sort((a, b) => b._score - a._score)
    .slice(0, 15); // Pocs resultats per al bot (menys context, més concís)

  if (scored.length === 0) {
    return { hits: [], answer: "No he trobat cap intervenció ni proposta de resolució relacionada amb la teva consulta.", mode: "none" };
  }

  // 4. Interpretació amb LLM
  const hitsText = scored.map((h) => {
    const isPR = h.docType === "proposta_resolucio";
    const dateStr = h.data ? formatDate(h.data) : "";
    const cleanText = h.textComplet ? dehyphenate(String(h.textComplet)).slice(0, 1500) : "";
    if (isPR) {
      return `---
ID: ${h.id}
Tipus: Proposta de Resolució
Títol: ${h.titol || ""}
Data: ${dateStr}
Estat: ${h.estat || ""}
Resum: ${h.resum || ""}
Text: ${cleanText}`;
    }
    return `---
ID: ${h.id}
Tipus: Intervenció
Polític: ${h.politic || ""}
Data: ${dateStr}
Tipus intervenció: ${h.tipusIntervencio || ""}
Comissió: ${h.comissio || "Ple"}
Resum: ${h.resum || ""}
Text: ${cleanText}`;
  }).join("\n");

  const userMsg = `Pregunta: ${query}\nIntenció: ${understanding.intent}\n\nDocuments trobats (${scored.length}):\n${hitsText}`;

  let answer: string;
  try {
    answer = await callLLM(INTERPRET_PROMPT, userMsg, 1500);
  } catch (e) {
    logger.error({ err: String(e) }, "[cerca-ia-core] Error interpretació");
    answer = "He trobat documents relacionats però no he pogut generar una resposta interpretada. Si us plau, prova-ho de nou.";
  }

  const hits: CercaIAHit[] = scored.map((h) => ({
    id: h.id,
    docType: h.docType,
    titol: h.titol,
    politic: h.politic,
    data: Math.floor(h.data.getTime() / 1000),
    resum: h.resum,
    tipusIntervencio: h.tipusIntervencio,
    comissio: h.comissio,
    estat: h.estat,
    score: h._score,
  }));

  return { hits, answer, mode: "semantic" };
}
