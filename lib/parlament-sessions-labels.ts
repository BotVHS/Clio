/**
 * Constants i etiquetes d'òrgans, càrrecs, acords i sessions del mòdul
 * Parlament — sense dependències (s'importa des del client). Els analitzadors
 * (lib/parlament-sessions-core.ts) les reexporten.
 */

export const ORGAN_TIPUS = [
  "PLE", "MESA", "JUNTA_PORTAVEUS", "DIPUTACIO_PERMANENT", "COMISSIO_LEGISLATIVA", "COMISSIO_REGLAMENT",
  "CONTROL", "SEGUIMENT", "ESTUDI", "INVESTIGACIO", "PONENCIA", "ALTRE",
] as const;
export type OrganTipus = (typeof ORGAN_TIPUS)[number];

export const ORGAN_TIPUS_LABELS: Record<OrganTipus, string> = {
  PLE: "Ple",
  MESA: "Mesa",
  JUNTA_PORTAVEUS: "Junta de Portaveus",
  DIPUTACIO_PERMANENT: "Diputació Permanent",
  COMISSIO_LEGISLATIVA: "Comissió legislativa",
  COMISSIO_REGLAMENT: "Comissió del Reglament",
  CONTROL: "Comissió de control (per llei)",
  SEGUIMENT: "Comissió de seguiment",
  ESTUDI: "Comissió d'estudi",
  INVESTIGACIO: "Comissió d'investigació",
  PONENCIA: "Ponència",
  ALTRE: "Altres òrgans",
};

/** Tipus que es mostren a la pestanya Comissions. */
export const TIPUS_COMISSIO: OrganTipus[] = [
  "COMISSIO_LEGISLATIVA", "COMISSIO_REGLAMENT", "CONTROL", "SEGUIMENT", "ESTUDI", "INVESTIGACIO",
];

export const ORGAN_CARRECS = ["PRESIDENT", "VICEPRESIDENT", "SECRETARI", "PORTAVEU", "MEMBRE", "SUPLENT", "ALTRE"] as const;
export type OrganCarrec = (typeof ORGAN_CARRECS)[number];

export const ORGAN_CARREC_LABELS: Record<OrganCarrec, string> = {
  PRESIDENT: "Presidència",
  VICEPRESIDENT: "Vicepresidència",
  SECRETARI: "Secretaria",
  PORTAVEU: "Portaveu",
  MEMBRE: "Membre",
  SUPLENT: "Suplent",
  ALTRE: "Altres",
};

/** Ordre de presentació dels càrrecs. */
export const ORGAN_CARREC_ORDRE: Record<OrganCarrec, number> = {
  PRESIDENT: 0, VICEPRESIDENT: 1, SECRETARI: 2, PORTAVEU: 3, MEMBRE: 4, SUPLENT: 5, ALTRE: 6,
};

export const RESULTATS_ACORD = ["APROVAT", "REBUTJAT", "SUBSTANCIAT", "TINGUDA", "POSPOSAT", "RETIRAT", "DECAIGUT", "ALTRE"] as const;
export type ResultatAcord = (typeof RESULTATS_ACORD)[number];

export const RESULTAT_ACORD_LABELS: Record<ResultatAcord, string> = {
  APROVAT: "Aprovat",
  REBUTJAT: "Rebutjat",
  SUBSTANCIAT: "Substanciat",
  TINGUDA: "Tinguda",
  POSPOSAT: "Posposat",
  RETIRAT: "Retirat",
  DECAIGUT: "Decaigut",
  ALTRE: "Altres",
};

export const SESSIO_ESTATS = ["CONVOCADA", "CELEBRADA", "SUSPESA"] as const;
export type SessioEstat = (typeof SESSIO_ESTATS)[number];

export const SESSIO_ESTAT_LABELS: Record<SessioEstat, string> = {
  CONVOCADA: "Convocada",
  CELEBRADA: "Celebrada",
  SUSPESA: "Suspesa",
};
