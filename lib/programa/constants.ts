/**
 * Programa electoral — constants i etiquetes compartides (client i servidor).
 *
 * Aquest fitxer no pot importar res de servidor (prisma, auth...): el fan servir
 * tant les pàgines client com les rutes API, l'MCP i els generadors de documents.
 */

export const PROGRAMA_ESTATS = ["EN_PREPARACIO", "EN_REVISIO", "APROVAT", "PUBLICAT", "ARXIVAT"] as const;
export type ProgramaEstatT = (typeof PROGRAMA_ESTATS)[number];

export const PUNT_ESTATS = ["ESBORRANY", "EN_DESENVOLUPAMENT", "EN_REVISIO", "APROVAT", "DESCARTAT"] as const;
export type PuntEstatT = (typeof PUNT_ESTATS)[number];

export const PRIORITATS = ["ALTA", "MITJANA", "BAIXA"] as const;
export type PrioritatT = (typeof PRIORITATS)[number];

export const ELEMENT_ESTATS = ["PENDENT", "EN_CURS", "ACCEPTAT", "DESCARTAT"] as const;
export type ElementEstatT = (typeof ELEMENT_ESTATS)[number];

export const ORIGENS = ["MANUAL", "IA", "MCP", "IMPORTAT", "PLANTILLA"] as const;
export type OrigenT = (typeof ORIGENS)[number];

export const PROGRAMA_ESTAT_LABEL: Record<ProgramaEstatT, string> = {
  EN_PREPARACIO: "En preparació",
  EN_REVISIO: "En revisió",
  APROVAT: "Aprovat",
  PUBLICAT: "Publicat",
  ARXIVAT: "Arxivat",
};

export const PUNT_ESTAT_LABEL: Record<PuntEstatT, string> = {
  ESBORRANY: "Esborrany",
  EN_DESENVOLUPAMENT: "En desenvolupament",
  EN_REVISIO: "En revisió",
  APROVAT: "Aprovat",
  DESCARTAT: "Descartat",
};

export const PRIORITAT_LABEL: Record<PrioritatT, string> = {
  ALTA: "Alta",
  MITJANA: "Mitjana",
  BAIXA: "Baixa",
};

export const ORIGEN_LABEL: Record<OrigenT, string> = {
  MANUAL: "Manual",
  IA: "Assistent IA",
  MCP: "MCP",
  IMPORTAT: "Importat",
  PLANTILLA: "Plantilla",
};

/**
 * Transicions d'estat d'un punt permeses (el servidor decideix qui pot fer-les,
 * vegeu lib/programa/acces.ts → potTransicio).
 */
export const PUNT_TRANSICIONS: Record<PuntEstatT, PuntEstatT[]> = {
  ESBORRANY: ["EN_DESENVOLUPAMENT", "DESCARTAT"],
  EN_DESENVOLUPAMENT: ["EN_REVISIO", "ESBORRANY", "DESCARTAT"],
  EN_REVISIO: ["APROVAT", "EN_DESENVOLUPAMENT", "DESCARTAT"],
  APROVAT: ["EN_DESENVOLUPAMENT"],
  DESCARTAT: ["ESBORRANY"],
};

/** Etiqueta del botó per a cada transició (from → to). */
export function etiquetaTransicio(from: PuntEstatT, to: PuntEstatT): string {
  if (to === "EN_DESENVOLUPAMENT" && from === "ESBORRANY") return "Començar a desenvolupar";
  if (to === "EN_DESENVOLUPAMENT" && from === "EN_REVISIO") return "Retornar amb comentaris";
  if (to === "EN_DESENVOLUPAMENT" && from === "APROVAT") return "Reobrir";
  if (to === "EN_REVISIO") return "Enviar a revisió";
  if (to === "APROVAT") return "Aprovar com a definitiu";
  if (to === "DESCARTAT") return "Descartar el punt";
  if (to === "ESBORRANY" && from === "DESCARTAT") return "Recuperar";
  if (to === "ESBORRANY") return "Tornar a esborrany";
  return PUNT_ESTAT_LABEL[to];
}

/** Transicions que requereixen comentari obligatori (retorn de revisió, reobrir). */
export function transicioRequereixComentari(from: PuntEstatT, to: PuntEstatT): boolean {
  return (from === "EN_REVISIO" && to === "EN_DESENVOLUPAMENT") || (from === "APROVAT" && to === "EN_DESENVOLUPAMENT");
}

/**
 * Àmbits competencials municipals (art. 25-26 LBRL / art. 66-67 TRLMRLC),
 * agrupats per fer anàlisi de cobertura del programa.
 */
export const AMBITS_MUNICIPALS: { key: string; label: string }[] = [
  { key: "seguretat", label: "Seguretat ciutadana i policia local" },
  { key: "civisme", label: "Civisme i convivència" },
  { key: "urbanisme", label: "Urbanisme i planejament" },
  { key: "habitatge", label: "Habitatge" },
  { key: "mobilitat", label: "Mobilitat, trànsit i aparcament" },
  { key: "via_publica", label: "Via pública, enllumenat i manteniment" },
  { key: "medi_ambient", label: "Medi ambient i sostenibilitat" },
  { key: "residus", label: "Residus i neteja viària" },
  { key: "aigua", label: "Aigua i clavegueram" },
  { key: "serveis_socials", label: "Serveis socials" },
  { key: "gent_gran", label: "Gent gran" },
  { key: "infancia_joventut", label: "Infància i joventut" },
  { key: "educacio", label: "Educació" },
  { key: "salut", label: "Salut pública" },
  { key: "cultura", label: "Cultura i festes" },
  { key: "llengua_identitat", label: "Llengua i identitat" },
  { key: "esports", label: "Esports" },
  { key: "comerc", label: "Comerç i mercats" },
  { key: "promocio_economica", label: "Promoció econòmica i ocupació" },
  { key: "turisme", label: "Turisme" },
  { key: "hisenda", label: "Hisenda, fiscalitat i taxes" },
  { key: "transparencia", label: "Transparència i bon govern" },
  { key: "participacio", label: "Participació ciutadana" },
  { key: "administracio", label: "Administració electrònica i serveis" },
  { key: "proteccio_civil", label: "Protecció civil i emergències" },
  { key: "immigracio", label: "Immigració i padró" },
  { key: "benestar_animal", label: "Benestar animal" },
];

export const AMBIT_LABEL: Record<string, string> = Object.fromEntries(AMBITS_MUNICIPALS.map((a) => [a.key, a.label]));

export const ODS_LABEL: Record<number, string> = {
  1: "Fi de la pobresa",
  2: "Fam zero",
  3: "Salut i benestar",
  4: "Educació de qualitat",
  5: "Igualtat de gènere",
  6: "Aigua neta i sanejament",
  7: "Energia neta",
  8: "Treball digne i creixement",
  9: "Indústria i infraestructures",
  10: "Reducció de desigualtats",
  11: "Ciutats sostenibles",
  12: "Consum responsable",
  13: "Acció climàtica",
  14: "Vida submarina",
  15: "Vida terrestre",
  16: "Pau i justícia",
  17: "Aliances",
};

/** Eixos per defecte en crear un programa nou (es poden editar després). */
export const EIXOS_PER_DEFECTE: { nom: string; color: string; descripcio: string }[] = [
  { nom: "Seguretat i convivència", color: "#B0001A", descripcio: "Un municipi on tothom pugui viure tranquil." },
  { nom: "Habitatge i urbanisme", color: "#0F4C81", descripcio: "Accés a l'habitatge i un model de poble/ciutat ordenat." },
  { nom: "Economia, comerç i ocupació", color: "#B45309", descripcio: "Impulsar l'activitat econòmica local i el comerç de proximitat." },
  { nom: "Serveis a les persones", color: "#047857", descripcio: "Serveis socials, educació, salut, gent gran i joventut." },
  { nom: "Identitat, cultura i llengua", color: "#7C3AED", descripcio: "Preservar i projectar la nostra identitat." },
  { nom: "Bon govern i fiscalitat", color: "#334155", descripcio: "Gestió eficient, transparent i amb impostos justos." },
];

export const EIX_COLORS = ["#B0001A", "#0F4C81", "#B45309", "#047857", "#7C3AED", "#334155", "#0E7490", "#BE185D"];

/** Tipus de contingut de Clio que es poden vincular a un punt. */
export const VINCLE_TIPUS = [
  "noticia",
  "municipi_decret",
  "municipi_ple",
  "municipi_junta",
  "municipi_compromis",
  "intervencio",
  "proposta_resolucio",
  "document_coneixement",
  "post_social",
  "drive_node",
] as const;
export type VincleTipusT = (typeof VINCLE_TIPUS)[number];

export const VINCLE_TIPUS_LABEL: Record<VincleTipusT, string> = {
  noticia: "Notícia",
  municipi_decret: "Decret d'alcaldia",
  municipi_ple: "Ple municipal",
  municipi_junta: "Junta de Govern",
  municipi_compromis: "Compromís del govern",
  intervencio: "Intervenció",
  proposta_resolucio: "Proposta de resolució",
  document_coneixement: "Base de Coneixement",
  post_social: "Xarxes socials",
  drive_node: "Arxiu",
};

/**
 * URL interna per obrir un contingut vinculat. El contingut municipal penja de
 * l'espai: `basePath` és el prefix de l'espai ("" al subdomini, "/municipi/{slug}" si no).
 */
export function urlVincle(tipus: string | null | undefined, id: string | null | undefined, basePath = ""): string | null {
  if (!tipus || !id) return null;
  switch (tipus) {
    case "municipi_decret": return `${basePath}/decrets/${id}`;
    case "municipi_ple": return `${basePath}/plens/${id}`;
    case "municipi_junta": return `${basePath}/juntes/${id}`;
    case "municipi_compromis": return `${basePath}/plens`;
    case "intervencio": return `/intervencio/${id}`;
    case "proposta_resolucio": return `/propostes-resolucio/${id}`;
    case "document_coneixement": return `/coneixement`;
    case "post_social": return `/xarxes-socials`;
    case "drive_node": return `/arxius`;
    case "noticia": return null;
    default: return null;
  }
}

/** Codi visible d'un punt: el manual o "ordreEix.ordrePunt" (1-based). */
export function codiPunt(punt: { codi?: string | null }, ordreEix: number | null, ordrePunt: number): string {
  if (punt.codi) return punt.codi;
  return ordreEix != null ? `${ordreEix + 1}.${ordrePunt + 1}` : `P${ordrePunt + 1}`;
}

/** Nom del partit als documents i prompts (configurable per si es ven a tercers). */
export const NOM_PARTIT_DEFECTE = "Aliança Catalana";

/** Envolta un text amb cometes baixes sense duplicar-les si ja en porta. */
export function cometes(s: string | null | undefined): string {
  const t = (s ?? "").trim().replace(/^[«"“'‘]+|[»"”'’]+$/g, "").trim();
  return `«${t}»`;
}
