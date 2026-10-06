/**
 * «Detector de patrons» (pestanya IA de cada institució). Ara es basa en les
 * alertes deterministes de lib/diputacions/alertes-core.ts (fraccionament,
 * menors al llindar, adjudicataris recurrents, una sola oferta, sense
 * publicitat, increments de retribucions, concentració de subvencions,
 * despesa temàtica, desviacions pressupostàries) i hi afegeix un resum
 * executiu redactat per la IA.
 *
 * IMPORTANT: són indicis per revisar, no acusacions.
 */

import { prisma } from "@/lib/prisma";
import { actualitzaAlertes } from "./alertes";
import { resumInstitucio } from "./ia-analisi";
import { REGLES, type ReglaAlerta, type Severitat } from "./alertes-core";

export type { Severitat };

export interface PatroDescrit {
  categoria: string;
  dades: Record<string, unknown>;
  descripcio: string;
  severitat: Severitat;
  recomanacio: string;
}

export interface DiputacioAnalisiResultat {
  patrons: PatroDescrit[];
  resumExecutiu: string;
  generatAt: string;
}

const ORDRE_SEV: Record<string, number> = { ALTA: 0, MITJANA: 1, BAIXA: 2 };

export async function generarDetectorPatrons(diputacioId: string, nom: string, anyExercici: number): Promise<DiputacioAnalisiResultat> {
  const dip = await prisma.diputacio.findUniqueOrThrow({ where: { id: diputacioId } });
  await actualitzaAlertes(dip);
  const desDe = new Date(Date.UTC(anyExercici - 1, 0, 1));
  const alertes = (
    await prisma.institucioAlerta.findMany({
      where: { diputacioId, estat: { not: "DESCARTADA" }, OR: [{ data: { gte: desDe } }, { data: null }] },
      take: 200,
    })
  ).sort((a, b) => (ORDRE_SEV[a.severitat] ?? 9) - (ORDRE_SEV[b.severitat] ?? 9) || Number(b.import ?? 0) - Number(a.import ?? 0));

  const patrons: PatroDescrit[] = alertes.slice(0, 40).map((a) => ({
    categoria: REGLES[a.regla as ReglaAlerta]?.label ?? a.regla,
    dades: { titol: a.titol, import: a.import ? Number(a.import) : null, entitat: a.entitat, ...(a.dades as Record<string, unknown> | null ?? {}) },
    descripcio: a.redaccioIa || a.descripcio,
    severitat: a.severitat as Severitat,
    recomanacio: "Revisar els expedients implicats (enllaços a l'alerta) i, si escau, sol·licitar-ne la documentació o formular-ne una pregunta.",
  }));

  let resumExecutiu: string;
  if (patrons.length === 0) {
    resumExecutiu = `No s'ha detectat cap patró destacable amb les dades disponibles de ${nom} des del ${anyExercici - 1}. Comproveu a la Configuració que les fonts estiguin sincronitzades.`;
  } else {
    try {
      resumExecutiu = await resumInstitucio(dip);
    } catch (err) {
      resumExecutiu = `S'han detectat ${patrons.length} patrons per revisar (${patrons.filter((p) => p.severitat === "ALTA").length} d'alta severitat). ` +
        `No s'ha pogut generar el resum amb IA: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
  return { patrons, resumExecutiu, generatAt: new Date().toISOString() };
}
