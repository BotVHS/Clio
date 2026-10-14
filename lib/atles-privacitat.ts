/**
 * Atles — minimització de dades (RGPD art. 9: l'afiliació revela opinions polítiques).
 * Mòdul PUR.
 *
 *  - Comptadors de militància: per sota del llindar (per defecte 3) es mostren "<3" a qui
 *    no té atles.persones (secret estadístic en municipis petits).
 *  - Noms de persones: els càrrecs públics (regidors) sempre; els membres d'òrgans amb
 *    atles.organs ≥ VIEW; els candidats amb atles.candidatures ≥ VIEW; la resta, només
 *    amb atles.persones ≥ VIEW. Contactes (telèfon/correu) mai en llistats: només per
 *    /persones/[id]/contacte (auditat).
 */

import type { AtlesComptador, AtlesPersonaRef } from "./atles-contracte";

export type Nivell = "NONE" | "VIEW" | "EDIT";

export interface PermisosAtlesEfectius {
  atles: Nivell;
  organs: Nivell;
  candidatures: Nivell;
  persones: Nivell;
  importar: boolean;
  exportar: boolean;
  configuracio: boolean;
}

export const potVeure = (n: Nivell) => n === "VIEW" || n === "EDIT";
export const potEditarNivell = (n: Nivell) => n === "EDIT";

/** Comptador emmascarat per a la UI ("<3") o el valor real. */
export function comptador(n: number, llindar: number, perm: Pick<PermisosAtlesEfectius, "persones">): AtlesComptador {
  if (potVeure(perm.persones) || n === 0 || n >= llindar) return n;
  return `<${llindar}` as AtlesComptador;
}

/** Codificació numèrica per al mapa: −2 emmascarat. */
export function comptadorMapa(n: number, llindar: number, perm: Pick<PermisosAtlesEfectius, "persones">): number {
  if (potVeure(perm.persones) || n === 0 || n >= llindar) return n;
  return -2;
}

export type ContextNom = "PUBLIC" | "ORGAN" | "CANDIDATURA" | "PERSONA";

/** Pot veure el nom d'una persona en aquest context? */
export function potVeureNom(context: ContextNom, perm: PermisosAtlesEfectius): boolean {
  if (potVeure(perm.persones)) return true;
  switch (context) {
    case "PUBLIC":
      return potVeure(perm.atles);
    case "ORGAN":
      return potVeure(perm.organs);
    case "CANDIDATURA":
      return potVeure(perm.candidatures);
    default:
      return false;
  }
}

export interface PersonaMinima {
  id: string;
  nom: string;
  cognoms?: string | null;
  sexe?: string | null;
  anonimitzada?: boolean;
  visibilitat?: string | null;
}

export function nomComplet(p: Pick<PersonaMinima, "nom" | "cognoms" | "anonimitzada">): string {
  if (p.anonimitzada) return "Persona eliminada";
  return [p.nom, p.cognoms].filter(Boolean).join(" ").trim();
}

/** Referència de persona minimitzada (sense contactes mai). */
export function personaRef(p: PersonaMinima | null | undefined, context: ContextNom, perm: PermisosAtlesEfectius): AtlesPersonaRef | null {
  if (!p) return null;
  const publica = p.visibilitat === "PUBLICA";
  const visible = potVeureNom(publica ? "PUBLIC" : context, perm);
  const sexe = p.sexe === "D" || p.sexe === "H" || p.sexe === "X" ? p.sexe : null;
  return {
    id: p.id,
    nom: visible ? nomComplet(p) : null,
    // El sexe només serveix per a la paritat: el veu qui gestiona candidatures
    sexe: potVeure(perm.candidatures) || potVeure(perm.persones) ? sexe : null,
  };
}

/** Dades d'anonimització (dret de supressió): preserva l'historial agregat. */
export function dadesAnonimitzacio(): { nom: string; cognoms: null; telefon: null; email: null; notes: null; userId: null; militantJoveId: null; anonimitzada: true; visibilitat: "PRIVADA"; consentimentAt: null } {
  return { nom: "Persona eliminada", cognoms: null, telefon: null, email: null, notes: null, userId: null, militantJoveId: null, anonimitzada: true, visibilitat: "PRIVADA", consentimentAt: null };
}

/**
 * Fitxa de persona per a qui NO té atles.persones (mode mínim). Es pot obrir només si la
 * persona és pública o apareix en un context que l'usuari pot veure (un càrrec amb
 * atles.organs, una candidatura amb atles.candidatures); i aleshores només es mostra
 * aquest context. Mai l'afiliació (art. 9 RGPD) ni si té telèfon o correu.
 */
export function contextFitxaMinima(
  p: { visibilitat?: string | null; teCarrecs: boolean; teCandidatures: boolean },
  perm: Pick<PermisosAtlesEfectius, "atles" | "organs" | "candidatures" | "persones">
): { visible: boolean; carrecs: boolean; candidatures: boolean; sexe: boolean } {
  if (potVeure(perm.persones)) return { visible: true, carrecs: true, candidatures: true, sexe: true };
  const carrecs = potVeure(perm.organs);
  const candidatures = potVeure(perm.candidatures);
  const visible = (p.visibilitat === "PUBLICA" && potVeure(perm.atles)) || (carrecs && p.teCarrecs) || (candidatures && p.teCandidatures);
  return { visible, carrecs, candidatures, sexe: candidatures };
}
