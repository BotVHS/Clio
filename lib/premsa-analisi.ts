/**
 * Servei d'anàlisi de notícies de premsa.
 *
 * ARQUITECTURA:
 *  Una única crida LLM per notícia que fa dues coses alhora:
 *   1. Analitza la notícia (resum, temes, entitats, sentiment)
 *   2. Puntua la rellevància (0-100) per a TOTS els termes de monitoratge
 *
 *  Avantatge respecte al sistema anterior (N+1 crides):
 *  - Notícia amb 10 termes: 11 crides → 1 crida
 *  - El model veu tots els termes de cop → millor coherència
 *  - DeepSeek 671B via cloud dóna qualitat molt superior a llama3.2:3b
 *
 * MODELS (per ordre de prioritat):
 *  1. OLLAMA_ANALISI_MODEL     (default: deepseek-v3.1:671b-cloud)
 *  2. OLLAMA_ANALISI_FALLBACK  (default: mistral:7b-instruct-v0.3-q4_K_M)
 *
 * THRESHOLD:
 *  PREMSA_RELEVANCIA_THRESHOLD (default: 70) — puntuació mínima per crear alerta
 *
 * Variables d'entorn:
 *  - OLLAMA_HOST
 *  - OLLAMA_API_KEY (opcional)
 *  - OLLAMA_ANALISI_MODEL
 *  - OLLAMA_ANALISI_FALLBACK
 *  - PREMSA_RELEVANCIA_THRESHOLD
 */

import { prisma } from "./prisma";
import { logger } from "./logger";

// ─── Configuració ─────────────────────────────────────────────────────────────

const OLLAMA_HOST       = process.env.OLLAMA_HOST || "http://localhost:11434";
const ANALISI_MODEL     = process.env.OLLAMA_ANALISI_MODEL    || "deepseek-v3.1:671b-cloud";
const FALLBACK_MODEL    = process.env.OLLAMA_ANALISI_FALLBACK || "mistral:7b-instruct-v0.3-q4_K_M";
const THRESHOLD         = parseInt(process.env.PREMSA_RELEVANCIA_THRESHOLD || "70", 10);
const ANALISI_TIMEOUT   = 120_000; // 2 min (DeepSeek 671B cloud pot trigar)
const FALLBACK_TIMEOUT  = 60_000;

function ollamaHeaders(): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) h["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
  return h;
}

// ─── Tipus ────────────────────────────────────────────────────────────────────

interface TermeInput {
  id: string;
  terme: string;
  userId: string;
}

interface NoticiaAnalisiCompleta {
  resumIA:   string;
  temes:     string[];
  entitats:  string[];
  ambit:     "LOCAL" | "CATALÀ" | "ESPANYOL" | "INTERNACIONAL";
  sentiment: "POSITIU" | "NEGATIU" | "NEUTRE";
  relevancia: Record<string, number>; // termeId → 0-100
}

// ─── Prompt de sistema ────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `Ets un analitzador expert en política catalana que treballa per a Aliança Catalana.

CONTEXT SOBRE ALIANÇA CATALANA:
- Partit independentista i catalanista, fundat per Sílvia Orriols
- Defensa la independència de Catalunya, la identitat nacional catalana i la llengua catalana
- Postura crítica envers la immigració massiva i les seves implicacions socials
- Segueix de prop: partits catalans (ERC, Junts, PSC, CUP, PP, Cs, VOX), Generalitat de Catalunya, Parlament, Consell de la República
- Interessa: seguretat pública, habitatge, cohesió social, educació en català, economia catalana, relació amb l'Estat espanyol, Europa
- Persones clau: Sílvia Orriols, Salvador Illa, Pere Aragonès, Carles Puigdemont, i qualsevol líder polític català o espanyol

La teva feina és analitzar notícies i determinar exactament quines són rellevants per a cada terme de monitoratge de l'organització.`;

// ─── Crida al LLM (amb fallback) ─────────────────────────────────────────────

async function callLLM(
  model: string,
  systemPrompt: string,
  userPrompt: string,
  timeoutMs: number,
): Promise<string> {
  const res = await fetch(`${OLLAMA_HOST}/api/chat`, {
    method:  "POST",
    headers: ollamaHeaders(),
    body: JSON.stringify({
      model,
      stream: false,
      format: "json",
      options: {
        temperature: 0.1,   // baixa temperatura per consistència
        num_predict: 2048,
      },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user",   content: userPrompt   },
      ],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Ollama ${model} error ${res.status}: ${body.slice(0, 200)}`);
  }

  const data = await res.json();
  return (data.message?.content || data.response || "").trim();
}

async function callLLMWithFallback(
  systemPrompt: string,
  userPrompt: string,
): Promise<string> {
  try {
    return await callLLM(ANALISI_MODEL, systemPrompt, userPrompt, ANALISI_TIMEOUT);
  } catch (err) {
    logger.warn({ err, model: ANALISI_MODEL }, "[premsa-analisi] Model primari ha fallat, usant fallback");
    return await callLLM(FALLBACK_MODEL, systemPrompt, userPrompt, FALLBACK_TIMEOUT);
  }
}

// ─── Anàlisi combinada (resum + termes) ──────────────────────────────────────

/**
 * Una sola crida LLM que:
 *  1. Genera resum, temes, entitats, àmbit i sentiment
 *  2. Puntua la rellevància (0-100) per a cada terme de monitoratge
 */
async function analyzeAndScore(
  titol:    string,
  resum:    string | null,
  contingut: string | null,
  termes:   TermeInput[],
): Promise<NoticiaAnalisiCompleta> {

  // Construïm el context de la notícia (fins 5000 caràcters)
  const noticiaContext = [
    `TÍTOL: ${titol}`,
    resum     ? `RESUM RSS: ${resum.slice(0, 500)}`       : null,
    contingut ? `CONTINGUT: ${contingut.slice(0, 4500)}`  : null,
  ].filter(Boolean).join("\n\n");

  // Construïm la llista de termes per avaluar
  const termesJson = termes.length > 0
    ? JSON.stringify(termes.map(t => ({ id: t.id, terme: t.terme })), null, 2)
    : "[]";

  const userPrompt = `Analitza aquesta notícia i retorna ÚNICAMENT un objecte JSON vàlid.

===NOTÍCIA===
${noticiaContext}

===TERMES DE MONITORATGE===
${termesJson}

===FORMAT DE RESPOSTA (JSON estricte, cap text addicional)===
{
  "resumIA": "resum neutral de 2-3 frases en català, informatiu i concís",
  "temes": ["tema1", "tema2", "tema3"],
  "entitats": ["Persona o institució 1", "Persona o institució 2"],
  "ambit": "LOCAL|CATALÀ|ESPANYOL|INTERNACIONAL",
  "sentiment": "POSITIU|NEGATIU|NEUTRE",
  "relevancia": {
    "<id_terme>": <puntuació 0-100>
  }
}

===CRITERIS DE PUNTUACIÓ (0-100) PER CADA TERME===
- 90-100: La notícia tracta DIRECTAMENT i en profunditat el terme (és el tema central)
- 70-89:  El terme és esmentat o és un tema rellevant secundari amb impacte clar
- 40-69:  El terme hi té relació tangencial o context sense ser el focus
- 0-39:   El terme no és rellevant per aquesta notícia

IMPORTANT:
- Sigues estricte: la majoria de termes haurien de tenir puntuació <70
- "sentiment" és respecte a Aliança Catalana i els seus interessos
- "ambit": LOCAL=municipi/comarca, CATALÀ=tot Catalunya, ESPANYOL=estat, INTERNACIONAL=exterior
- "entitats": persones, partits, institucions, empreses esmentades
- Inclou TOTS els termes de la llista a "relevancia", fins i tot els irrellevants (puntuació 0)
- Respon ÚNICAMENT amb el JSON, sense cap explicació ni text extra`;

  const raw = await callLLMWithFallback(SYSTEM_PROMPT, userPrompt);

  // Parse robust: extreu el JSON fins i tot si hi ha text extra
  let parsed: Partial<NoticiaAnalisiCompleta> = {};
  try {
    parsed = JSON.parse(raw);
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try { parsed = JSON.parse(match[0]); } catch { /* parsed remains {} */ }
    }
  }

  // Validació i sanitització de la sortida
  const validAmbits  = ["LOCAL", "CATALÀ", "ESPANYOL", "INTERNACIONAL"] as const;
  const validSentiments = ["POSITIU", "NEGATIU", "NEUTRE"] as const;

  const relevancia: Record<string, number> = {};
  if (parsed.relevancia && typeof parsed.relevancia === "object") {
    for (const [id, score] of Object.entries(parsed.relevancia)) {
      const n = Number(score);
      if (!isNaN(n)) relevancia[id] = Math.max(0, Math.min(100, Math.round(n)));
    }
  }
  // Assegura que tots els termes tenen puntuació (0 per defecte si LLM els ha omès)
  for (const t of termes) {
    if (!(t.id in relevancia)) relevancia[t.id] = 0;
  }

  return {
    resumIA:  typeof parsed.resumIA === "string" && parsed.resumIA.length > 5
      ? parsed.resumIA
      : "Sense resum disponible.",
    temes: Array.isArray(parsed.temes)
      ? (parsed.temes as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 8)
      : [],
    entitats: Array.isArray(parsed.entitats)
      ? (parsed.entitats as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 10)
      : [],
    ambit: validAmbits.includes(parsed.ambit as never)
      ? (parsed.ambit as NoticiaAnalisiCompleta["ambit"])
      : "CATALÀ",
    sentiment: validSentiments.includes(parsed.sentiment as never)
      ? (parsed.sentiment as NoticiaAnalisiCompleta["sentiment"])
      : "NEUTRE",
    relevancia,
  };
}

// ─── Pre-filtratge ràpid (sense LLM) ─────────────────────────────────────────

/**
 * Normalitza text per a comparació: minúscules, sense accents, sense puntuació.
 */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Pre-filtratge lleuger: si el terme té una coincidència textual clara al títol
 * o temes, li assigna una puntuació mínima garantida de 80.
 * Evita cridar el LLM per termes obviament rellevants.
 * Retorna un mapa termeId → puntuació pre-assignada (o null si cal LLM).
 */
function prefilter(
  titol:    string,
  temes:    string[],
  termes:   TermeInput[],
): Map<string, number | null> {
  const normTitol  = normalize(titol);
  const normTemes  = normalize(temes.join(" "));
  const textRapid  = `${normTitol} ${normTemes}`;

  const result = new Map<string, number | null>();
  for (const t of termes) {
    const normTerme = normalize(t.terme);
    const words = normTerme.split(/\s+/).filter(w => w.length > 2);

    // Coincidència exacta del terme al títol → molt alta confiança
    if (normTitol.includes(normTerme)) {
      result.set(t.id, 92);
    }
    // Totes les paraules del terme al text ràpid → alta confiança
    else if (words.length > 0 && words.every(w => textRapid.includes(w))) {
      result.set(t.id, 80);
    }
    // Almenys la meitat de les paraules significatives
    else if (words.length > 1) {
      const matches = words.filter(w => textRapid.includes(w));
      if (matches.length >= Math.ceil(words.length / 2)) {
        result.set(t.id, 65); // rellevant però cal confirmar amb LLM
      } else {
        result.set(t.id, null); // LLM decideix
      }
    } else {
      result.set(t.id, null); // LLM decideix
    }
  }
  return result;
}

// ─── Funció principal ─────────────────────────────────────────────────────────

/**
 * Processa una notícia pendent:
 *  1. Genera resum IA, temes, entitats, àmbit i sentiment
 *  2. Puntua la rellevància per a tots els termes actius (0-100)
 *  3. Crea AlertaNoticia per a les coincidències ≥ THRESHOLD
 */
export async function analyzeNoticiaAsync(noticiaId: string): Promise<void> {
  try {
    const noticia = await prisma.noticia.findUnique({
      where:  { id: noticiaId },
      select: { id: true, titol: true, resum: true, contingut: true, processatIA: true },
    });

    if (!noticia || noticia.processatIA === "COMPLETAT") return;

    await prisma.noticia.update({
      where: { id: noticiaId },
      data:  { processatIA: "PROCESSANT" },
    });

    // ── Termes actius ─────────────────────────────────────────────────────────
    const termes = await prisma.termeMonitoratge.findMany({
      where:  { actiu: true },
      select: { id: true, userId: true, terme: true },
    });

    // ── Anàlisi combinada ─────────────────────────────────────────────────────
    logger.info(
      { noticiaId, model: ANALISI_MODEL, nTermes: termes.length },
      "[premsa-analisi] Iniciant anàlisi combinada"
    );

    const analisi = await analyzeAndScore(
      noticia.titol,
      noticia.resum,
      noticia.contingut,
      termes,
    );

    // ── Actualitza la notícia ─────────────────────────────────────────────────
    await prisma.noticia.update({
      where: { id: noticiaId },
      data: {
        resumIA:       analisi.resumIA,
        temes:         analisi.temes,
        processatIA:   "COMPLETAT",
        processatIAAt: new Date(),
        analisiError:  null,
      },
    });

    // ── Crea alertes per termes ≥ THRESHOLD ──────────────────────────────────
    let alertesCreades = 0;
    for (const terme of termes) {
      // Combina pre-filtre (si ja hi ha puntuació alta garantida) + LLM score
      const preScore = prefilter(
        noticia.titol,
        analisi.temes,
        [terme],
      ).get(terme.id) ?? null;

      const llmScore  = analisi.relevancia[terme.id] ?? 0;
      // Si el pre-filtre dona ≥80 però el LLM no confirma, fa mitjana ponderada
      const finalScore = preScore !== null && preScore >= 80 && llmScore < THRESHOLD
        ? Math.round((preScore * 0.4) + (llmScore * 0.6))
        : llmScore;

      if (finalScore >= THRESHOLD) {
        try {
          await prisma.alertaNoticia.upsert({
            where: {
              userId_noticiaId_termeId: {
                userId:    terme.userId,
                noticiaId: noticiaId,
                termeId:   terme.id,
              },
            },
            create: {
              userId:          terme.userId,
              noticiaId:       noticiaId,
              termeId:         terme.id,
              llegida:         false,
              relevanciaScore: finalScore,
            },
            update: {
              relevanciaScore: finalScore,
            },
          });
          alertesCreades++;
        } catch (err) {
          logger.warn({ noticiaId, termeId: terme.id, err }, "[premsa-analisi] Error creant alerta");
        }
      }
    }

    logger.info(
      {
        noticiaId,
        model:         ANALISI_MODEL,
        temes:         analisi.temes,
        entitats:      analisi.entitats,
        ambit:         analisi.ambit,
        sentiment:     analisi.sentiment,
        alertesCreades,
        threshold:     THRESHOLD,
        scores:        analisi.relevancia,
      },
      "[premsa-analisi] Notícia analitzada"
    );

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ noticiaId, err }, "[premsa-analisi] Error en l'anàlisi");

    try {
      await prisma.noticia.update({
        where: { id: noticiaId },
        data: {
          processatIA:  "ERROR",
          analisiError: msg.slice(0, 500),
        },
      });
    } catch { /* ignore */ }
  }
}

/**
 * Processa en batch totes les notícies pendents (màx. `limit` per crida).
 * Prioritza notícies amb termes de monitoratge al títol.
 * Processa en paral·lel (màx. CONCURRENCY concurrent) per buidar la cua més ràpid.
 */
export async function processPendingNoticies(limit = 100): Promise<number> {
  // Obtenim termes actius per fer pre-priorització
  const termes = await prisma.termeMonitoratge.findMany({
    where: { actiu: true },
    select: { terme: true },
  });
  const termesLower = termes.map((t) => normalize(t.terme));

  // Primer: notícies PENDENT que contenen termes al títol (prioritat alta)
  const prioritzades = await prisma.noticia.findMany({
    where: {
      processatIA: "PENDENT",
      OR: termesLower.length
        ? termesLower.map((t) => ({ titol: { contains: t, mode: "insensitive" as const } }))
        : [{ id: { not: "" } }],
    },
    orderBy: { publicatAt: "desc" },
    take: Math.ceil(limit * 0.4), // 40% del batch per notícies prioritàries
    select: { id: true },
  });

  const prioritzadesIds = new Set(prioritzades.map((n) => n.id));

  // Resta: FIFO de les més antigues
  const resta = await prisma.noticia.findMany({
    where: {
      processatIA: "PENDENT",
      id: { notIn: [...prioritzadesIds] },
    },
    orderBy: { createdAt: "asc" },
    take: limit - prioritzades.length,
    select: { id: true },
  });

  const pendents = [...prioritzades, ...resta];
  if (!pendents.length) return 0;

  logger.info(
    {
      count: pendents.length,
      prioritzades: prioritzades.length,
      model: ANALISI_MODEL,
      threshold: THRESHOLD,
    },
    "[premsa-analisi] Processant notícies pendents"
  );

  // Processament paral·lel amb concurrència limitada
  const CONCURRENCY = 5;
  for (let i = 0; i < pendents.length; i += CONCURRENCY) {
    const chunk = pendents.slice(i, i + CONCURRENCY);
    await Promise.all(chunk.map((n) => analyzeNoticiaAsync(n.id)));
  }

  return pendents.length;
}
