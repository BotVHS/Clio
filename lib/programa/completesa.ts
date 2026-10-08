/**
 * Programa electoral — completesa d'un punt (0-100), checklist determinista.
 * Funció pura (client-safe): la fa servir el servidor per desnormalitzar
 * `ProgramaPunt.completesa` i la UI per mostrar "què falta".
 */

import type { ElementEstatT } from "./constants";
import type { TipusElementT } from "./tipus";
import type { ChecklistItem } from "./types";

export interface CompletesaInput {
  diagnosi: string | null;
  problema: string | null;
  missatgeClau: string | null;
  textDefinitiu: string | null;
  textDefinitiuAt: Date | string | null;
  elements: { tipus: TipusElementT; estat: ElementEstatT; dades: unknown; updatedAt: Date | string }[];
  /** Actes de programa que referencien aquest punt (puntIds) */
  actesRelacionades: number;
}

function teCostICalendari(dades: unknown): boolean {
  const d = (dades ?? {}) as { cost?: { tipus?: string; importMin?: number; importMax?: number }; calendari?: { anyInici?: number } };
  const teCost = d.cost?.tipus === "SENSE_COST" || d.cost?.importMin != null || d.cost?.importMax != null;
  return !!teCost && d.calendari?.anyInici != null;
}

/** Hi ha compromisos acceptats modificats després del darrer text definitiu? */
export function textDesactualitzat(input: Pick<CompletesaInput, "textDefinitiuAt" | "elements">): boolean {
  if (!input.textDefinitiuAt) return false;
  const t = new Date(input.textDefinitiuAt).getTime();
  return input.elements.some(
    (e) => (e.tipus === "MESURA" || e.tipus === "OBJECTIU") && e.estat === "ACCEPTAT" && new Date(e.updatedAt).getTime() > t + 1000
  );
}

export function calculaChecklist(input: CompletesaInput): ChecklistItem[] {
  const n = (tipus: TipusElementT, estats: ElementEstatT[] = ["ACCEPTAT"]) =>
    input.elements.filter((e) => e.tipus === tipus && estats.includes(e.estat)).length;
  const mesuresAcc = input.elements.filter((e) => e.tipus === "MESURA" && e.estat === "ACCEPTAT");
  const vius: ElementEstatT[] = ["PENDENT", "EN_CURS", "ACCEPTAT"];

  return [
    { key: "diagnosi", label: "Diagnosi redactada", ok: (input.diagnosi?.trim().length ?? 0) >= 200, pes: 10, pestanya: "fitxa", ajuda: "Escriu una diagnosi de com està el municipi en aquest tema (mínim un paràgraf)." },
    { key: "dades", label: "Almenys 2 dades amb font", ok: n("DADA") >= 2, pes: 10, pestanya: "fitxa", ajuda: "Afegeix dades objectives verificades (Idescat, Ajuntament, Mossos...)." },
    { key: "problema", label: "Problema definit", ok: (input.problema?.trim().length ?? 0) >= 40, pes: 5, pestanya: "fitxa", ajuda: "Defineix en poques frases el problema que volem resoldre." },
    { key: "objectius", label: "Almenys 2 objectius validats", ok: n("OBJECTIU") >= 2, pes: 10, pestanya: "fitxa", ajuda: "Defineix què volem aconseguir durant el mandat." },
    { key: "indicadors", label: "Indicadors d'èxit", ok: n("INDICADOR") >= 1, pes: 5, pestanya: "fitxa", ajuda: "Afegeix com a mínim un indicador amb meta." },
    { key: "mesures", label: "Almenys 3 mesures acceptades", ok: mesuresAcc.length >= 3, pes: 15, pestanya: "mesures", ajuda: "Accepta les mesures que formaran part del programa." },
    { key: "mesures_cost", label: "Mesures amb cost i calendari", ok: mesuresAcc.length > 0 && mesuresAcc.every((m) => teCostICalendari(m.dades)), pes: 10, pestanya: "mesures", ajuda: "Cada mesura acceptada ha de tenir cost estimat i any de mandat." },
    { key: "escolta", label: "Escolta feta (entitats/veïns)", ok: n("DEMANDA", vius) + input.actesRelacionades >= 1, pes: 10, pestanya: "escolta", ajuda: "Vincula actes de reunions o demandes veïnals al punt." },
    { key: "argumentari", label: "Argumentari preparat", ok: n("ARGUMENT", vius) >= 2, pes: 5, pestanya: "argumentari", ajuda: "Prepara com a mínim 2 respostes a crítiques o preguntes de debat." },
    { key: "missatge", label: "Missatge clau", ok: (input.missatgeClau?.trim().length ?? 0) >= 10, pes: 5, pestanya: "fitxa", ajuda: "Resumeix el punt en una frase de campanya." },
    { key: "riscos", label: "Riscos avaluats", ok: n("RISC", vius) >= 1, pes: 5, pestanya: "argumentari", ajuda: "Identifica almenys un risc i com el mitigarem." },
    { key: "text", label: "Text definitiu al dia", ok: (input.textDefinitiu?.trim().length ?? 0) >= 200 && !textDesactualitzat(input), pes: 10, pestanya: "text-definitiu", ajuda: "Redacta (o regenera) el text definitiu després dels darrers canvis a les mesures." },
  ];
}

export function calculaCompletesa(input: CompletesaInput): { completesa: number; checklist: ChecklistItem[] } {
  const checklist = calculaChecklist(input);
  const completesa = checklist.reduce((acc, i) => acc + (i.ok ? i.pes : 0), 0);
  return { completesa: Math.min(100, completesa), checklist };
}
