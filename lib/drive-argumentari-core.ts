/**
 * Argumentari — constants i tipus compartits amb el client (sense dependències
 * de servidor). El prompt i la validació de la resposta són a
 * lib/drive-argumentari-prompt.ts; la part amb BD i LLM, a lib/drive-argumentari.ts.
 */
import type { AskSource } from "./drive-ask";

export const SECCIONS = ["missatgesClau", "dadesXifres", "atacsRespostes", "queNoDir"] as const;
export type Seccio = (typeof SECCIONS)[number];

export const ETIQUETA_SECCIO: Record<Seccio, string> = {
  missatgesClau: "Missatges clau",
  dadesXifres: "Dades i xifres",
  atacsRespostes: "Atacs previsibles i respostes",
  queNoDir: "Què no dir",
};

export interface PuntArgumentari {
  text: string;
  /** Només a "atacsRespostes": la resposta a l'atac */
  resposta?: string;
  /** Números de font citats [n] (≥1) */
  cites: number[];
}

export type ArgumentariSeccions = Record<Seccio, PuntArgumentari[]>;

export interface FontArgumentari extends AskSource {
  /** "drive" = fragment d'un fitxer; la resta, resultats de la cerca universal */
  tipus: "drive" | "intervencio" | "proposta_resolucio" | "municipi_decret" | "coneixement" | "post_social";
  /** Node del Drive (tipus "drive") */
  nodeId?: string;
  /** URL relativa de Clio (resultats de la cerca universal) */
  url?: string;
}

export const MAX_TEMA = 500;
export const MAX_PUNTS_PER_SECCIO = 8;

/** "Argumentari - <tema> (AAAA-MM-DD).docx" */
export function nomArgumentari(tema: string, d: Date = new Date()): string {
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(d);
  const t = tema.replace(/[/\\:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80).trim();
  return `Argumentari - ${t || "sense tema"} (${dia}).docx`;
}
