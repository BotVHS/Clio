/**
 * "Pregunta a la IA" per a diputacions — mateix motor que Cerca IA
 * (lib/cerca-ia-core.ts: callLLM) però amb un context propi construït a
 * partir de: (a) els agregats numèrics reals de lib/diputacions/agregats.ts
 * (mai inventats per l'LLM) i (b) cerca semàntica sobre el text de les actes
 * (lib/embeddings.ts + lib/vector-math.ts), igual que la resta de "Cerca IA"
 * de l'aplicació.
 */

import { prisma } from "@/lib/prisma";
import { callLLM } from "@/lib/cerca-ia-core";
import { generateEmbedding } from "@/lib/embeddings";
import { cosineSimilarity } from "@/lib/vector-math";
import { diputacioAgregats } from "./agregats";

const SYSTEM_PROMPT = `Ets un assistent que respon preguntes sobre una diputació catalana (institució
que dona suport als municipis d'una província) fent servir NOMÉS les dades
que se't proporcionen al context — mai inventis xifres, noms d'empreses o
fets que no apareguin explícitament al context.

Regles:
- Respon en català, de manera clara i directa, com si expliquessis les dades
  a algú que no coneix la institució.
- Si el context no té prou informació per respondre amb seguretat, digues-ho
  explícitament en lloc d'inventar-t'ho.
- Quan citis una xifra concreta (pressupost, import, retribució), indica de
  quin any és.
- Si detectes que la pregunta busca "trobar corrupció" o similar, respon amb
  les dades disponibles però deixa clar que qualsevol patró que apuntis és
  només un indici per revisar manualment, no una acusació.`;

function formatEuro(n: number): string {
  return n.toLocaleString("ca-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
}

async function actesRellevants(diputacioId: string, pregunta: string, top = 5) {
  const actes = await prisma.diputacioActa.findMany({
    where: { diputacioId, embeddingAt: { not: null } },
    select: { id: true, titol: true, data: true, textExtret: true, embedding: true },
  });
  if (actes.length === 0) return [];

  const queryEmbedding = await generateEmbedding(pregunta).catch(() => null);
  if (!queryEmbedding) return [];

  return actes
    .map((a) => ({
      ...a,
      score: cosineSimilarity(queryEmbedding, (a.embedding as unknown as number[]) ?? []),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, top)
    .filter((a) => a.score > 0.3);
}

function buildContext(nom: string, agregats: Awaited<ReturnType<typeof diputacioAgregats>>, actes: Awaited<ReturnType<typeof actesRellevants>>): string {
  const parts: string[] = [`# ${nom}`];

  if (agregats.pressupostPerAny.length > 0) {
    parts.push("## Pressupost per any (despesa, classificació econòmica)");
    parts.push(agregats.pressupostPerAny.map((p) => `- ${p.anyExercici}: ${formatEuro(p.total)}`).join("\n"));
  }
  if (agregats.pressupostPerConcepte.length > 0) {
    parts.push("## Principals partides pressupostàries (darrer any)");
    parts.push(agregats.pressupostPerConcepte.map((c) => `- ${c.concepte}: ${formatEuro(c.import)}`).join("\n"));
  }
  parts.push("## Licitacions");
  parts.push(
    `- Total contractes registrats: ${agregats.licitacions.totalContractes}\n` +
    `- Import total adjudicat: ${formatEuro(agregats.licitacions.importTotal)}\n` +
    `- Concentració en els 3 principals proveïdors: ${agregats.licitacions.concentracioTop3Pct}%`
  );
  if (agregats.licitacions.topProveidors.length > 0) {
    parts.push("### Principals proveïdors adjudicataris");
    parts.push(agregats.licitacions.topProveidors.map((p) => `- ${p.nom}: ${formatEuro(p.import)} (${p.nContractes} contractes)`).join("\n"));
  }
  if (agregats.retribucions.any) {
    parts.push("## Retribucions");
    parts.push(
      `- Any ${agregats.retribucions.any}: mitjana ${formatEuro(agregats.retribucions.mitjana)}, ` +
      `mediana ${formatEuro(agregats.retribucions.mediana)}, ${agregats.retribucions.nCarrecs} càrrecs amb retribució registrada`
    );
  }
  parts.push(`## Composició\n- Diputats/càrrecs registrats manualment: ${agregats.nCarrecsComposicio}`);

  if (actes.length > 0) {
    parts.push("## Fragments d'actes rellevants per a la pregunta");
    for (const a of actes) {
      parts.push(`### ${a.titol} (${new Date(a.data).toLocaleDateString("ca-ES")})\n${(a.textExtret ?? "").slice(0, 1500)}`);
    }
  }

  return parts.join("\n\n");
}

export interface PreguntaResult {
  resposta: string;
  contextUsat: string;
}

export async function preguntaSobreDiputacio(diputacioId: string, nom: string, pregunta: string): Promise<PreguntaResult> {
  const [agregats, actes] = await Promise.all([
    diputacioAgregats(diputacioId),
    actesRellevants(diputacioId, pregunta),
  ]);
  const context = buildContext(nom, agregats, actes);
  const resposta = await callLLM(SYSTEM_PROMPT, `Context:\n\n${context}\n\nPregunta: ${pregunta}`, 1200);
  return { resposta, contextUsat: context };
}
