/**
 * Avisos estatutaris d'un òrgan (pur): combina l'avaluació del servidor (nombreOk,
 * vacants obligatòries, mandat, reunions) amb les regles del tipus d'òrgan del catàleg
 * (membres imparells, mínim de membres). Per defecte (Estatuts 2024, art. 23.2): comitè
 * executiu amb nombre imparell de membres, mínim 3, President/a i Secretari/ària obligatoris.
 */

import type { AtlesCarrec, AtlesOrganResum, AtlesTipusOrgan } from "@/lib/atles-contracte";

export interface AvisEstatutari {
  clau: string;
  severitat: "error" | "avis" | "info";
  text: string;
  ref?: string | null;
}

/** Membres efectius: càrrecs vigents amb persona assignada (una persona compta un cop). */
export function membresEfectius(carrecs: ReadonlyArray<Pick<AtlesCarrec, "persona" | "dataFi">>): number {
  const ids = new Set<string>();
  for (const c of carrecs) if (!c.dataFi && c.persona) ids.add(c.persona.id);
  return ids.size;
}

export function avisosOrgan(
  organ: Pick<AtlesOrganResum, "nombreOk" | "motiuNombre" | "vacantsObligatoris" | "mandatCaducat" | "diesFiMandat" | "fiMandat" | "reunioVencuda" | "diesSenseReunio" | "estat" | "membres">,
  tipus: Pick<AtlesTipusOrgan, "membresImparell" | "minMembres" | "maxMembres" | "reunioCadaDies" | "refEstatuts"> | null,
  opts: { membres?: number; diesAvisMandat?: number; senseReunions?: boolean } = {}
): AvisEstatutari[] {
  if (organ.estat === "DISSOLT") return [];
  const out: AvisEstatutari[] = [];
  const n = opts.membres ?? organ.membres;
  const ref = tipus?.refEstatuts ?? null;

  if (organ.vacantsObligatoris.length) {
    out.push({ clau: "obligatoris", severitat: "error", text: `Falten càrrecs obligatoris: ${organ.vacantsObligatoris.join(", ")}.`, ref });
  }
  const membres = n === 1 ? "1 membre" : `${n} membres`;
  const abans = out.length;
  if (tipus) {
    if (tipus.minMembres && n < tipus.minMembres) out.push({ clau: "minim", severitat: "avis", text: `Té ${membres} i n'ha de tenir com a mínim ${tipus.minMembres}${tipus.membresImparell ? " (nombre imparell)" : ""}.`, ref });
    else if (tipus.membresImparell && n > 0 && n % 2 === 0) out.push({ clau: "imparell", severitat: "avis", text: `Té ${membres}: el nombre ha de ser imparell.`, ref });
    if (tipus.maxMembres && n > tipus.maxMembres) out.push({ clau: "maxim", severitat: "avis", text: `Té ${membres} i el màxim és ${tipus.maxMembres}.`, ref });
  }
  // Si el catàleg no ho explica però el servidor ho detecta, mostrem el seu motiu
  if (out.length === abans && !organ.nombreOk && organ.motiuNombre) out.push({ clau: "nombre", severitat: "avis", text: organ.motiuNombre, ref });
  if (organ.mandatCaducat) {
    out.push({ clau: "mandat", severitat: "avis", text: `El mandat va caducar${organ.fiMandat ? ` el ${organ.fiMandat.split("-").reverse().join("/")}` : ""}: cal renovar l'òrgan.`, ref });
  } else if (organ.diesFiMandat !== null && organ.diesFiMandat <= (opts.diesAvisMandat ?? 90)) {
    out.push({ clau: "mandat-proper", severitat: "info", text: `El mandat acaba d'aquí a ${organ.diesFiMandat} dies: prepara la renovació.`, ref });
  }
  if (organ.reunioVencuda) {
    out.push({
      clau: "reunio",
      severitat: "avis",
      text:
        organ.diesSenseReunio === null
          ? `No hi ha cap reunió registrada${tipus?.reunioCadaDies ? ` (cal reunir-se cada ${tipus.reunioCadaDies} dies)` : ""}.`
          : opts.senseReunions
            ? `Encara no hi ha cap reunió registrada des de la constitució, fa ${organ.diesSenseReunio} dies${tipus?.reunioCadaDies ? ` (cal reunir-se cada ${tipus.reunioCadaDies} dies)` : ""}.`
            : `Fa ${organ.diesSenseReunio} dies de la darrera reunió registrada${tipus?.reunioCadaDies ? ` (cal cada ${tipus.reunioCadaDies} dies)` : ""}.`,
      ref,
    });
  }
  return out;
}
