/**
 * "Detector de patrons" — mateix patró en 3 fases que
 * lib/municipi-analista.ts (generar candidats → redactar-los amb IA →
 * sintetitzar), adaptat a dades tabulars de contractació/pressupostos.
 *
 * IMPORTANT: els patrons són heurístiques sobre dades públiques, pensades
 * perquè un humà les revisi — mai afirmen frau ni corrupció. Tot el text
 * generat per l'LLM ha de mantenir aquest to (vegeu SYSTEM_PROMPT).
 */

import { prisma } from "@/lib/prisma";
import { callLLM } from "@/lib/cerca-ia-core";
import { pressupostTotalPerAny, licitacionsStats } from "./agregats";

export type Severitat = "ALTA" | "MITJANA" | "BAIXA";

export interface PatroCandidat {
  categoria: "concentracio_proveidors" | "pujada_pressupost" | "coincidencia_noms" | "procediment_restrictiu";
  dades: Record<string, unknown>;
}

export interface PatroDescrit extends PatroCandidat {
  descripcio: string;
  severitat: Severitat;
  recomanacio: string;
}

export interface DiputacioAnalisiResultat {
  patrons: PatroDescrit[];
  resumExecutiu: string;
  generatAt: string;
}

const SYSTEM_PROMPT_PATRO = `Ets un analista de dades públiques d'una institució (diputació). Se't dóna un
"candidat de patró" detectat automàticament per codi (no per tu) a partir de
dades de contractació/pressupostos ja publicades. La teva feina és NOMÉS
redactar-lo de forma clara, neutra i professional per a l'equip que ho revisarà.

Regles estrictes:
- MAI afirmis frau, corrupció, il·legalitat o mala fe. Aquestes dades públiques
  poden tenir explicacions completament legítimes (concurrència limitada per la
  naturalesa del servei, inflació, etc.).
- Descriu només el que diuen les dades ("el proveïdor X concentra un Y% de
  l'import adjudicat"), sense qualificar les persones o empreses implicades.
- La "recomanacio" ha de ser sempre una acció de revisió humana concreta
  (ex: "revisar els expedients d'aquest proveïdor per confirmar que segueixen
  procediment ordinari"), mai una conclusió.
- Retorna NOMÉS JSON vàlid: {"descripcio": "...", "severitat": "ALTA"|"MITJANA"|"BAIXA", "recomanacio": "..."}`;

const SYSTEM_PROMPT_SINTESI = `Ets un analista de dades públiques. Se't donen diversos patrons ja redactats
sobre una diputació catalana en un any concret. Escriu un resum executiu breu
(4-6 frases, en català) que contextualitzi els patrons sense treure
conclusions acusatòries — el to ha de ser el d'un informe de transparència,
no una investigació periodística. Acaba sempre recordant que són indicis per
revisar, no conclusions.`;

function toNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

// ─── Fase 1: candidats (codi pur, sense LLM) ────────────────────────────────

async function detectarConcentracioProveidors(diputacioId: string): Promise<PatroCandidat | null> {
  const stats = await licitacionsStats(diputacioId);
  if (stats.importTotal <= 0 || stats.concentracioTop3Pct < 40) return null;
  return {
    categoria: "concentracio_proveidors",
    dades: {
      concentracioTop3Pct: stats.concentracioTop3Pct,
      topProveidors: stats.topProveidors.slice(0, 3),
      importTotal: stats.importTotal,
    },
  };
}

async function detectarPujadesPressupost(diputacioId: string): Promise<PatroCandidat[]> {
  const perAny = await pressupostTotalPerAny(diputacioId);
  const candidats: PatroCandidat[] = [];
  for (let i = 1; i < perAny.length; i++) {
    const anterior = perAny[i - 1];
    const actual = perAny[i];
    if (anterior.total <= 0) continue;
    const variacioPct = Math.round(((actual.total - anterior.total) / anterior.total) * 1000) / 10;
    if (Math.abs(variacioPct) >= 20) {
      candidats.push({
        categoria: "pujada_pressupost",
        dades: { anyAnterior: anterior.anyExercici, anyActual: actual.anyExercici, totalAnterior: anterior.total, totalActual: actual.total, variacioPct },
      });
    }
  }
  return candidats;
}

function tokensDistintius(nom: string): string[] {
  const STOPWORDS = new Set(["sl", "sa", "slu", "sccl", "i", "de", "del", "la", "les", "el", "els", "d", "s"]);
  return nom
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !STOPWORDS.has(t));
}

async function detectarCoincidenciesNoms(diputacioId: string): Promise<PatroCandidat[]> {
  const [carrecs, licitacions] = await Promise.all([
    prisma.diputacioCarrec.findMany({ where: { diputacioId }, select: { nom: true, carrec: true } }),
    prisma.diputacioLicitacio.findMany({ where: { diputacioId }, select: { adjudicatari: true, objecte: true, importAdjudicacio: true } }),
  ]);
  if (carrecs.length === 0 || licitacions.length === 0) return [];

  const candidats: PatroCandidat[] = [];
  for (const carrec of carrecs) {
    const tokensCarrec = tokensDistintius(carrec.nom);
    if (tokensCarrec.length === 0) continue;
    for (const lic of licitacions) {
      if (!lic.adjudicatari) continue;
      const tokensAdjudicatari = tokensDistintius(lic.adjudicatari);
      const coincident = tokensCarrec.find((t) => tokensAdjudicatari.includes(t));
      if (coincident) {
        candidats.push({
          categoria: "coincidencia_noms",
          dades: {
            carrec: carrec.nom, carrecRol: carrec.carrec,
            adjudicatari: lic.adjudicatari, objecte: lic.objecte,
            importAdjudicacio: toNum(lic.importAdjudicacio), tokenCoincident: coincident,
          },
        });
      }
    }
  }
  return candidats.slice(0, 10); // limita per no saturar l'LLM ni la UI
}

async function generarCandidats(diputacioId: string): Promise<PatroCandidat[]> {
  const [concentracio, pujades, coincidencies] = await Promise.all([
    detectarConcentracioProveidors(diputacioId),
    detectarPujadesPressupost(diputacioId),
    detectarCoincidenciesNoms(diputacioId),
  ]);
  return [...(concentracio ? [concentracio] : []), ...pujades, ...coincidencies];
}

// ─── Fase 2: redacció amb IA ─────────────────────────────────────────────────

async function redactarPatro(candidat: PatroCandidat): Promise<PatroDescrit> {
  try {
    const raw = await callLLM(SYSTEM_PROMPT_PATRO, JSON.stringify(candidat), 500);
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
    return {
      ...candidat,
      descripcio: String(parsed.descripcio ?? "Patró detectat, sense descripció generada."),
      severitat: (["ALTA", "MITJANA", "BAIXA"].includes(parsed.severitat) ? parsed.severitat : "BAIXA") as Severitat,
      recomanacio: String(parsed.recomanacio ?? "Revisar manualment les dades associades."),
    };
  } catch {
    return { ...candidat, descripcio: "Patró detectat automàticament (descripció no disponible).", severitat: "BAIXA", recomanacio: "Revisar manualment les dades associades." };
  }
}

// ─── Orquestració completa ──────────────────────────────────────────────────

export async function generarDetectorPatrons(diputacioId: string, nom: string, anyExercici: number): Promise<DiputacioAnalisiResultat> {
  const candidats = await generarCandidats(diputacioId);
  const patrons = await Promise.all(candidats.map(redactarPatro));

  let resumExecutiu: string;
  if (patrons.length === 0) {
    resumExecutiu = `No s'ha detectat cap patró destacable amb les dades disponibles de ${nom} per a ${anyExercici}.`;
  } else {
    try {
      resumExecutiu = await callLLM(
        SYSTEM_PROMPT_SINTESI,
        `Diputació: ${nom}\nAny: ${anyExercici}\nPatrons:\n${JSON.stringify(patrons, null, 2)}`,
        600
      );
    } catch {
      resumExecutiu = `S'han detectat ${patrons.length} patró(ns) per revisar manualment. Vegeu el detall de cada un.`;
    }
  }

  return { patrons, resumExecutiu, generatAt: new Date().toISOString() };
}
