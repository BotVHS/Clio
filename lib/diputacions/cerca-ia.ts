/**
 * «Pregunta a la IA» sobre una institució. Context = (a) agregats numèrics
 * reals (lib/diputacions/agregats.ts, mai inventats per l'LLM), (b) les alertes
 * vigents i (c) els documents més rellevants de la cerca universal
 * (Meilisearch híbrid, o Postgres si no hi és): fragments d'actes, contractes,
 * subvencions, convenis, retribucions i agenda.
 */

import { prisma } from "@/lib/prisma";
import { callLLM } from "@/lib/cerca-ia-core";
import { diputacioAgregats } from "./agregats";
import { cercaInstitucions } from "./cerca-server";
import { TIPUS_DOC_INFO } from "./cerca-core";

const SYSTEM_PROMPT = `Ets un assistent que respon preguntes sobre una institució supramunicipal catalana (diputació, consell comarcal o AMB) fent servir NOMÉS les dades del context — mai inventis xifres, noms d'empreses o fets que no hi apareguin.

Regles:
- Respon en català, clar i directe.
- Si el context no té prou informació, digues-ho explícitament.
- Quan citis una xifra, indica'n l'any i la font (contracte, subvenció, acta...). Cita els documents amb [n] segons la numeració del context.
- Qualsevol patró que assenyalis és un indici per revisar, no una acusació.`;

function formatEuro(n: number): string {
  return n.toLocaleString("ca-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
}

export interface PreguntaResult {
  resposta: string;
  contextUsat: string;
  fonts: Array<{ n: number; titol: string; ruta: string; tipus: string }>;
}

export async function preguntaSobreDiputacio(diputacioId: string, nom: string, pregunta: string): Promise<PreguntaResult> {
  const dip = await prisma.diputacio.findUniqueOrThrow({ where: { id: diputacioId }, select: { slug: true } });
  const [agregats, alertes, cerca] = await Promise.all([
    diputacioAgregats(diputacioId),
    prisma.institucioAlerta.findMany({ where: { diputacioId, estat: { not: "DESCARTADA" }, severitat: { in: ["ALTA", "MITJANA"] } }, orderBy: { import: "desc" }, take: 15, select: { titol: true, descripcio: true } }),
    cercaInstitucions({ q: pregunta, filtres: { institucions: [dip.slug] }, mode: "hibrid", limit: 12 }).catch(() => null),
  ]);

  const parts: string[] = [`# ${nom}`];
  if (agregats.pressupostPerAny.length) {
    parts.push("## Pressupost de despeses per any (aprovat / liquidat)");
    parts.push(agregats.pressupostPerAny.map((p) => `- ${p.anyExercici}: ${formatEuro(p.total)}${p.liquidat ? ` / liquidat ${formatEuro(p.liquidat)}` : ""}`).join("\n"));
  }
  if (agregats.pressupostPerConcepte.length) {
    parts.push("## Principals polítiques de despesa (darrer any)");
    parts.push(agregats.pressupostPerConcepte.map((c) => `- ${c.concepte}: ${formatEuro(c.import)}`).join("\n"));
  }
  const l = agregats.licitacions;
  parts.push(`## Contractació\n- Contractes adjudicats: ${l.totalContractes} per ${formatEuro(l.importTotal)} (menors: ${l.menors.n}, ${formatEuro(l.menors.import)}; amb una sola oferta: ${l.unaOferta})\n- Concentració top 3: ${l.concentracioTop3Pct}%`);
  if (l.topProveidors.length) parts.push(l.topProveidors.map((p) => `- ${p.nom}: ${formatEuro(p.import)} (${p.nContractes} contractes)`).join("\n"));
  const s = agregats.subvencions;
  if (s.n) {
    parts.push(`## Subvencions\n- ${s.n} concessions per ${formatEuro(s.import)}`);
    parts.push(s.topBeneficiaris.map((b) => `- ${b.nom}: ${formatEuro(b.import)} (${b.n})`).join("\n"));
  }
  if (agregats.retribucions.any) {
    const r = agregats.retribucions;
    parts.push(`## Retribucions ${r.any}\n- Mitjana ${formatEuro(r.mitjana)}, mediana ${formatEuro(r.mediana)}, ${r.nCarrecs} càrrecs${r.maxim ? `; màxima: ${r.maxim.nom} (${formatEuro(r.maxim.import)})` : ""}`);
  }
  if (agregats.deute.length) parts.push(`## Deute viu\n${agregats.deute.slice(-5).map((d) => `- ${d.any}: ${formatEuro(d.deuteViu)}`).join("\n")}`);
  if (alertes.length) parts.push(`## Alertes detectades\n${alertes.map((a) => `- ${a.titol}: ${a.descripcio}`).join("\n")}`);

  const fonts: PreguntaResult["fonts"] = [];
  if (cerca?.resultats.length) {
    parts.push("## Documents rellevants per a la pregunta");
    cerca.resultats.forEach((r, i) => {
      fonts.push({ n: i + 1, titol: r.titol, ruta: r.ruta, tipus: r.tipus });
      const data = r.data ? new Date(r.data * 1000).toISOString().slice(0, 10) : "";
      parts.push(`[${i + 1}] ${TIPUS_DOC_INFO[r.tipus]?.label ?? r.tipus}: ${r.titol} ${data}${r.import ? ` · ${formatEuro(r.import)}` : ""}\n${r.text.slice(0, 1500)}`);
    });
  }
  const context = parts.join("\n\n");
  const resposta = await callLLM(SYSTEM_PROMPT, `Context:\n\n${context}\n\nPregunta: ${pregunta}`, 1500);
  return { resposta, contextUsat: context, fonts };
}
