/**
 * Programa electoral — contracte de l'assistent IA (client-safe).
 *
 * Les rutes POST /api/municipi/programa/punts/:puntId/ia i
 * POST /api/municipi/programa/:programaId/ia reben { operacio, params } i
 * responen NDJSON: {type:"step",message} … {type:"done",resultat} | {type:"error",error}.
 *
 * Regla de governança: la IA PROPOSA i l'equip DECIDEIX. Cap operació crea
 * elements directament: retornen `suggeriments` que la UI mostra en una
 * previsualització; l'usuari en selecciona i es creen via POST elements/lot
 * amb `origenIA` (queden en PENDENT amb origen IA). Els esborranys de text no
 * es desen mai automàticament. Les anàlisis (agrupar_idees, detectar_buits,
 * coherencia) sí que es desen a `analisiIA` perquè són informatives.
 */

import type { CrearElementBody } from "../hooks-programa";

/** Suggeriment d'element que la UI pot crear tal qual (via elements/lot). */
export interface SuggerimentElement extends CrearElementBody {
  /** Per què l'IA ho proposa (es mostra a la previsualització, no es desa) */
  motiu?: string;
  /** Referències a material del context ([REF:id]) */
  refs?: string[];
}

export const OPERACIONS_PUNT = {
  redactar_definitiu: { label: "Redactar el text definitiu", descripcio: "Esborrany del document definitiu a partir de la fitxa i les mesures acceptades.", icona: "FileCheck" },
  suggerir_mesures: { label: "Suggerir mesures", descripcio: "Propostes concretes a partir de la diagnosi, demandes, idees i posicions del partit.", icona: "ListChecks" },
  diagnosi: { label: "Redactar diagnosi", descripcio: "Esborrany de diagnosi a partir de les dades, notícies i material vinculat.", icona: "Stethoscope" },
  objectius: { label: "Suggerir objectius i indicadors", descripcio: "Objectius de mandat i KPI mesurables.", icona: "Target" },
  processar_acta: { label: "Processar una acta", descripcio: "Resum, acords, demandes i compromisos d'una acta de reunió.", icona: "FileText" },
  agrupar_idees: { label: "Agrupar la pluja d'idees", descripcio: "Agrupa idees, detecta duplicats i recomana les millors.", icona: "Lightbulb" },
  detectar_buits: { label: "Detectar buits", descripcio: "Què li falta al punt per ser sòlid i preguntes obertes.", icona: "SearchCheck" },
  argumentari: { label: "Preparar argumentari i riscos", descripcio: "Crítiques previsibles amb resposta curta i llarga, i riscos.", icona: "MessagesSquare" },
  missatges: { label: "Generar missatges i eslògans", descripcio: "Missatge clau, eslògans i textos per a xarxes.", icona: "Megaphone" },
  posicions_rivals: { label: "Cercar posicions dels rivals", descripcio: "Posicions d'altres partits a partir de notícies i posts recents.", icona: "Swords" },
  cercar_material: { label: "Cercar material a Clio", descripcio: "Intervencions, propostes, decrets, coneixement i notícies relacionades.", icona: "Search" },
  reescriure: { label: "Reescriure un text", descripcio: "Més concret, més curt, to de campanya o correcció.", icona: "Wand2" },
} as const;
export type OperacioPunt = keyof typeof OPERACIONS_PUNT;

export const OPERACIONS_PROGRAMA = {
  coherencia: { label: "Anàlisi de coherència", descripcio: "Contradiccions, alineament amb el partit, riscos pressupostaris i buits de cobertura.", icona: "ShieldCheck" },
  resum_executiu: { label: "Redactar el resum executiu", descripcio: "Resum executiu del programa complet.", icona: "FileText" },
  introduccio: { label: "Redactar la carta del cap de llista", descripcio: "Pròleg del document complet.", icona: "PenLine" },
  classificar_idees: { label: "Classificar la safata d'idees", descripcio: "Proposa a quin punt va cada idea sense punt.", icona: "Inbox" },
  proposar_punts: { label: "Proposar punts nous", descripcio: "Punts que falten segons la cobertura de competències i el programa marc.", icona: "Sparkles" },
} as const;
export type OperacioPrograma = keyof typeof OPERACIONS_PROGRAMA;

export type ReescriureInstruccio = "MES_CONCRET" | "MES_CURT" | "TO_CAMPANYA" | "CORREGIR";

/** Paràmetres per operació (params del body). */
export interface ParamsPunt {
  redactar_definitiu: Record<string, never>;
  suggerir_mesures: { n?: number };
  diagnosi: Record<string, never>;
  objectius: Record<string, never>;
  processar_acta: { elementId: string };
  agrupar_idees: Record<string, never>;
  detectar_buits: Record<string, never>;
  argumentari: Record<string, never>;
  missatges: Record<string, never>;
  posicions_rivals: Record<string, never>;
  cercar_material: { query?: string };
  reescriure: { text: string; instruccio: ReescriureInstruccio };
}

/** Resultat (camp `resultat` de l'esdeveniment done). */
export interface ResultatsPunt {
  /** Markdown (esborrany per a l'editor; NO desat) */
  redactar_definitiu: { text: string; avisos?: string[] };
  diagnosi: { text: string; avisos?: string[] };
  reescriure: { text: string };
  /** Suggeriments a previsualitzar i seleccionar */
  suggerir_mesures: { suggeriments: SuggerimentElement[] };
  objectius: { suggeriments: SuggerimentElement[] };
  argumentari: { suggeriments: SuggerimentElement[] };
  missatges: { suggeriments: SuggerimentElement[]; missatgeClau?: string };
  posicions_rivals: { suggeriments: SuggerimentElement[] };
  cercar_material: { suggeriments: SuggerimentElement[] };
  /** Desa resum/acords a l'acta i retorna demandes/tasques suggerides */
  processar_acta: { resum: string; acords: string[]; suggeriments: SuggerimentElement[] };
  /** Desat a punt.analisiIA.pluja */
  agrupar_idees: { grups: { nom: string; ideaIds: string[]; sintesi: string }[]; duplicats: string[][]; recomanades: string[]; resum: string };
  /** Desat a punt.analisiIA.buits */
  detectar_buits: { buits: { area: string; descripcio: string; suggeriment: string; gravetat: "ALTA" | "MITJANA" | "BAIXA" }[]; preguntesObertes: string[]; fortaleses: string[] };
}

export interface ParamsPrograma {
  coherencia: Record<string, never>;
  resum_executiu: Record<string, never>;
  introduccio: Record<string, never>;
  classificar_idees: Record<string, never>;
  proposar_punts: Record<string, never>;
}

export interface ResultatsPrograma {
  /** Desat a programa.analisiIA */
  coherencia: {
    contradiccions: { descripcio: string; puntIds: string[] }[];
    alineament: { puntId: string; valoracio: "ALINEAT" | "PARCIAL" | "DESALINEAT"; comentari: string }[];
    riscosPressupostaris: string[];
    cobertura: { ambit: string; label: string; punts: number }[];
    recomanacions: string[];
    resum: string;
  };
  resum_executiu: { text: string };
  introduccio: { text: string };
  classificar_idees: { assignacions: { elementId: string; titol: string; puntId: string | null; puntTitol: string | null; score: number }[] };
  proposar_punts: { punts: { titol: string; resum: string; eixNom: string | null; ambits: string[]; motiu: string }[] };
}
