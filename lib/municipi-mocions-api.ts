/**
 * Preparador de mocions («Preparar el ple» → Mocions) — contracte de l'API
 * (part pura, client + servidor).
 *
 * Una MOCIÓ EN PREPARACIÓ és una moció NOSTRA (grup municipal d'Aliança
 * Catalana) que l'equip redacta per presentar al ple: idea → context →
 * redacció (exposició de motius + acords) → anàlisi (viabilitat jurídica,
 * competència, coherència, previsió de vots, esmenes) → materials (argumentari,
 * intervenció oral, nota de premsa, xarxes) → presentada → resultat → arxiu.
 *
 * El context pot venir de: adjunts propis de la moció (textos o fitxers), la
 * Base de Coneixement del municipi (textos i mocions de l'arxiu,
 * lib/municipi-coneixement-api.ts), el projecte de preparació del ple vinculat,
 * el cercador municipal (plens, decrets, JGL, compromisos) i, si l'usuari hi té
 * accés, el corpus del partit.
 *
 * Permís: `preparacio` (VIEW per llegir, EDIT per escriure i fer servir la IA).
 *
 *   GET    {apiBase}/mocions?preparacioId&estat                 → { items: MocioLlista[], config: ConfigMocions }
 *   POST   {apiBase}/mocions  MocioCrear                        → MocioDetall (201)
 *   GET    {apiBase}/mocions/{id}                               → MocioDetall
 *   PATCH  {apiBase}/mocions/{id}  MocioPatch                   → MocioDetall
 *          (si inclou titol/exposicioMotius/acords/trasllats, es desa una VERSIÓ nova amb `notaVersio`)
 *   DELETE {apiBase}/mocions/{id}                               → { ok: true }
 *   POST   {apiBase}/mocions/{id}/duplicar                      → MocioDetall (201)
 *
 *   POST   {apiBase}/mocions/{id}/adjunts  multipart (file, nom?, tipus?) o JSON { nom, text, tipus? } → AdjuntMocio (201)
 *   DELETE {apiBase}/mocions/{id}/adjunts/{adjuntId}            → { ok: true }
 *   GET    {apiBase}/mocions/{id}/adjunts/{adjuntId}            → fitxer original
 *
 *   GET    {apiBase}/mocions/{id}/suggeriments                  → SuggerimentsContext (mocions i textos similars de la Base de Coneixement + cerca municipal)
 *   GET    {apiBase}/mocions/{id}/dossier                       → el dossier JSON que rep la IA (transparència)
 *
 *   POST   {apiBase}/mocions/{id}/ia  { operacio: OperacioIA, instruccions?, minuts? } → { estat: "PROCESSANT" }
 *          (en segon pla; el client fa polling de GET /mocions/{id} mentre iaEstat === "PROCESSANT")
 *
 *   POST   {apiBase}/mocions/{id}/versions/{versioId}/restaurar → MocioDetall
 *   GET    {apiBase}/mocions/{id}/exportar?format=docx|md       → fitxer
 *   POST   {apiBase}/mocions/{id}/arxivar                       → { mocioArxiuId } (la copia a l'arxiu de la Base de Coneixement amb el resultat)
 *
 *   GET    {apiBase}/mocions/config                             → ConfigMocions
 *   PUT    {apiBase}/mocions/config  Partial<ConfigMocions>     → ConfigMocions
 */

import type { EsmenaMocio, ResultatMocio, TipusMocio, VotGrup } from "./municipi-coneixement-api";

export const ESTATS_MOCIO = ["IDEA", "ESBORRANY", "EN_REVISIO", "LLESTA", "PRESENTADA", "DEBATUDA", "RETIRADA", "DESCARTADA"] as const;
export type EstatMocio = (typeof ESTATS_MOCIO)[number];
export const ESTAT_MOCIO_LABEL: Record<EstatMocio, string> = {
  IDEA: "Idea",
  ESBORRANY: "Esborrany",
  EN_REVISIO: "En revisió",
  LLESTA: "Llesta per presentar",
  PRESENTADA: "Presentada (registre)",
  DEBATUDA: "Debatuda",
  RETIRADA: "Retirada",
  DESCARTADA: "Descartada",
};
/** Flux principal (per a l'stepper); RETIRADA i DESCARTADA en queden fora */
export const FLUX_ESTATS_MOCIO: EstatMocio[] = ["IDEA", "ESBORRANY", "EN_REVISIO", "LLESTA", "PRESENTADA", "DEBATUDA"];

export const OPERACIONS_IA = ["REDACTAR", "MILLORAR", "ANALITZAR", "ARGUMENTARI", "COMUNICACIO", "ESMENES"] as const;
export type OperacioIA = (typeof OPERACIONS_IA)[number];
export const OPERACIO_IA_INFO: Record<OperacioIA, { label: string; descripcio: string }> = {
  REDACTAR: { label: "Redactar la moció", descripcio: "Redacta títol, exposició de motius, acords i trasllats a partir de la idea i el context. Es desa com a versió nova." },
  MILLORAR: { label: "Millorar el text", descripcio: "Reescriu el text actual seguint les teves instruccions (to, extensió, dades, enfocament). Versió nova." },
  ANALITZAR: { label: "Analitzar la viabilitat", descripcio: "Competència municipal, encaix jurídic, impacte econòmic i informes preceptius, coherència amb el partit, previsió de vot per grup, riscos i checklist." },
  ARGUMENTARI: { label: "Argumentari i intervenció", descripcio: "Missatge clau, arguments amb dades, intervenció oral cronometrada, rèpliques a cada grup i preguntes difícils." },
  COMUNICACIO: { label: "Comunicació", descripcio: "Nota de premsa, posts per a X, Instagram/Facebook i missatge de WhatsApp." },
  ESMENES: { label: "Preveure esmenes", descripcio: "Esmenes probables de cada grup i resposta recomanada (acceptar, transaccionar o rebutjar) amb text transaccional." },
};

export type EstatIA = "PROCESSANT" | "COMPLETAT" | "ERROR";

// ─── Resultats de la IA (JSON desat a la moció) ───────────────────────────────

export type Nivell = "ALT" | "MITJA" | "BAIX";

export interface AnalisiMocio {
  resum: string;
  /** 0-100: probabilitat que s'aprovi */
  probabilitatAprovacio: number | null;
  competencia: {
    /** PROPIA | DELEGADA | IMPROPIA | ALIENA (cal "instar" una altra administració) */
    tipus: "PROPIA" | "DELEGADA" | "IMPROPIA" | "ALIENA";
    explicacio: string;
    normativa: string[];
  };
  viabilitatJuridica: { nivell: Nivell; explicacio: string; riscImpugnacio: string | null };
  impacteEconomic: { teImpacte: boolean; estimacio: string | null; requereixInformeIntervencio: boolean; explicacio: string };
  informesPreceptius: string[];
  coherencia: { ambPartit: string; ambProgramaElectoral: string | null; contradiccions: string[] };
  previsioVots: Array<{ grup: string; grupId: string | null; sentit: "FAVOR" | "CONTRA" | "ABSTENCIO" | "INCERT"; confianca: Nivell; motiu: string }>;
  aliats: string[];
  riscos: Array<{ risc: string; nivell: Nivell; mitigacio: string }>;
  millores: string[];
  checklist: Array<{ tasca: string; feta: boolean }>;
  /** Ids de les fonts del dossier que s'han fet servir */
  fonts: string[];
}

export interface ArgumentariMocio {
  missatgeClau: string;
  arguments: Array<{ titol: string; text: string; dada: string | null; font: string | null }>;
  intervencio: { minuts: number; text: string };
  repliques: Array<{ grup: string; argumentPrevist: string; resposta: string }>;
  preguntesDificils: Array<{ pregunta: string; resposta: string }>;
  frasesCurtes: string[];
}

export interface ComunicacioMocio {
  notaPremsa: { titular: string; subtitol: string; cos: string };
  xarxes: Array<{ canal: "X" | "INSTAGRAM" | "FACEBOOK" | "WHATSAPP" | "TELEGRAM"; text: string }>;
  eslogan: string | null;
}

export interface EsmenesPrevistesMocio {
  esmenes: Array<{
    grup: string;
    tipus: "TOTALITAT" | "MODIFICACIO" | "ADDICIO" | "SUPRESSIO";
    punt: number | null;
    textPrevist: string;
    probabilitat: Nivell;
    resposta: "ACCEPTAR" | "TRANSACCIONAR" | "REBUTJAR";
    textTransaccional: string | null;
    motiu: string;
  }>;
  liniesVermelles: string[];
}

// ─── Entitats ─────────────────────────────────────────────────────────────────

export interface AdjuntMocio {
  id: string;
  nom: string;
  /** CONTEXT | MOCIO_ALTRE | DADES | NORMATIVA | NOTICIA | ALTRE */
  tipus: string;
  caracters: number;
  teFitxer: boolean;
  mimeType: string | null;
  createdAt: string;
}
export const TIPUS_ADJUNT_MOCIO = ["CONTEXT", "MOCIO_ALTRE", "DADES", "NORMATIVA", "NOTICIA", "ALTRE"] as const;
export const TIPUS_ADJUNT_MOCIO_LABEL: Record<(typeof TIPUS_ADJUNT_MOCIO)[number], string> = {
  CONTEXT: "Context",
  MOCIO_ALTRE: "Moció de referència",
  DADES: "Dades",
  NORMATIVA: "Normativa",
  NOTICIA: "Notícia",
  ALTRE: "Altres",
};

export interface VersioMocio {
  id: string;
  numero: number;
  titol: string;
  exposicioMotius: string;
  acords: string[];
  trasllats: string[];
  /** MANUAL | IA | MCP | RESTAURADA */
  origen: "MANUAL" | "IA" | "MCP" | "RESTAURADA";
  nota: string | null;
  model: string | null;
  autorNom: string | null;
  createdAt: string;
}

export interface MocioLlista {
  id: string;
  titol: string;
  tipus: TipusMocio;
  estat: EstatMocio;
  tema: string | null;
  preparacioId: string | null;
  preparacioTitol: string | null;
  dataPle: string | null;
  /** Data límit per registrar-la (calculada amb la configuració si no s'ha fixat) */
  dataLimit: string | null;
  resultat: ResultatMocio | null;
  nAcords: number;
  nContext: number;
  teAnalisi: boolean;
  probabilitatAprovacio: number | null;
  iaEstat: EstatIA | null;
  autorNom: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface ContextVinculat {
  textos: Array<{ id: string; titol: string; tipus: string; caracters: number }>;
  mocions: Array<{ id: string; titol: string; presentant: string; dataPle: string | null; resultat: ResultatMocio }>;
}

export interface MocioDetall extends MocioLlista {
  /** La idea / objectiu polític de partida (brief) */
  objectiu: string | null;
  /** Instruccions per a la IA: to, enfocament, línies vermelles... */
  instruccions: string | null;
  /** Justificació de la urgència (mocions d'urgència) */
  justificacioUrgencia: string | null;
  ambits: string[];
  etiquetes: string[];
  /** Regidors signants (text lliure) */
  signants: string | null;
  /** Altres grups coproposants (mocions conjuntes) */
  grupsConjunts: string[];
  numeroRegistre: string | null;
  dataPresentacio: string | null;
  /** Text vigent */
  exposicioMotius: string;
  acords: string[];
  trasllats: string[];
  /** Resultat real al ple (un cop debatuda) */
  votacio: VotGrup[];
  esmenesRebudes: EsmenaMocio[];
  notesDebat: string | null;
  analisi: AnalisiMocio | null;
  analisiAt: string | null;
  argumentari: ArgumentariMocio | null;
  argumentariAt: string | null;
  comunicacio: ComunicacioMocio | null;
  comunicacioAt: string | null;
  esmenesPrevistes: EsmenesPrevistesMocio | null;
  esmenesPrevistesAt: string | null;
  iaOperacio: OperacioIA | null;
  iaFase: string | null;
  iaError: string | null;
  adjunts: AdjuntMocio[];
  context: ContextVinculat;
  versions: VersioMocio[];
  /** Moció de l'arxiu creada en arxivar-la */
  mocioArxiuId: string | null;
  /** Text complet compost (Markdown) llest per copiar */
  textComplet: string;
  /** Avisos de format/procediment detectats sense IA (acords sense infinitiu, termini vençut...) */
  avisos: string[];
  grups: Array<{ id: string; nom: string; sigles: string | null; color: string; govern: boolean; propi: boolean }>;
  regidorsPropis: Array<{ id: string; nom: string; carrec: string | null; portaveu: boolean }>;
  /** Model d'IA de l'espai (null: cap de configurat) */
  model: string | null;
  potCorpus: boolean;
}

export interface MocioCrear {
  titol: string;
  objectiu?: string | null;
  tipus?: TipusMocio;
  preparacioId?: string | null;
  dataPle?: string | null;
  tema?: string | null;
  /** Context de la Base de Coneixement a vincular d'entrada */
  contextTextIds?: string[];
  contextMocioIds?: string[];
  /** Crear a partir d'una moció de l'arxiu (plantilla / altre municipi): en copia el text */
  desDeMocioArxiuId?: string | null;
}

export interface MocioPatch {
  titol?: string;
  tipus?: TipusMocio;
  estat?: EstatMocio;
  objectiu?: string | null;
  instruccions?: string | null;
  justificacioUrgencia?: string | null;
  tema?: string | null;
  ambits?: string[];
  etiquetes?: string[];
  signants?: string | null;
  grupsConjunts?: string[];
  numeroRegistre?: string | null;
  preparacioId?: string | null;
  dataPle?: string | null;
  dataLimit?: string | null;
  dataPresentacio?: string | null;
  exposicioMotius?: string;
  acords?: string[];
  trasllats?: string[];
  /** Nota de la versió (si es modifica el text) */
  notaVersio?: string | null;
  resultat?: ResultatMocio | null;
  votacio?: VotGrup[];
  esmenesRebudes?: EsmenaMocio[];
  notesDebat?: string | null;
  contextTextIds?: string[];
  contextMocioIds?: string[];
  /** Marca o desmarca un ítem del checklist de l'anàlisi */
  checklist?: { index: number; feta: boolean };
}

export interface SuggerimentsContext {
  mocions: Array<{ id: string; titol: string; presentant: string; dataPle: string | null; resultat: ResultatMocio; tema: string | null; puntuacio: number; vinculada: boolean }>;
  textos: Array<{ id: string; titol: string; tipus: string; tema: string | null; puntuacio: number; vinculat: boolean }>;
  /** Resultats del cercador municipal (plens, decrets, JGL, compromisos) */
  municipal: Array<{ font: string; id: string; titol: string; data: string | null; extracte: string; url: string | null }>;
}

/** Paràmetres del ROM del municipi per a les mocions */
export interface ConfigMocions {
  /** Nom oficial: "Ajuntament de ..." */
  nomOficial: string | null;
  /** Dies (naturals) abans del ple per registrar una moció */
  diesPresentacio: number;
  /** Hores abans del ple per presentar esmenes */
  horesEsmenes: number;
  /** Mocions per grup i ple (null: sense límit) */
  limitPerGrup: number | null;
  /** Minuts per torn d'intervenció */
  minutsIntervencio: number;
  /** Text de capçalera habitual (fórmula de presentació) */
  formulaPresentacio: string | null;
  /** Destinataris habituals dels trasllats */
  trasllatsHabituals: string[];
  /** Notes del ROM (articles, pràctiques...) que la IA ha de respectar */
  notesRom: string | null;
}

export const CONFIG_MOCIONS_DEFECTE: ConfigMocions = {
  nomOficial: null,
  diesPresentacio: 7,
  horesEsmenes: 24,
  limitPerGrup: null,
  minutsIntervencio: 5,
  formulaPresentacio: null,
  trasllatsHabituals: [],
  notesRom: null,
};

// ─── Utilitats pures ──────────────────────────────────────────────────────────

const ORDINALS = ["Primer", "Segon", "Tercer", "Quart", "Cinquè", "Sisè", "Setè", "Vuitè", "Novè", "Desè", "Onzè", "Dotzè", "Tretzè", "Catorzè", "Quinzè"];
export function ordinal(i: number): string {
  return ORDINALS[i] ?? `${i + 1}è`;
}

/** Data límit de registre: dataPle - diesPresentacio (si no s'ha fixat a mà). */
export function calculaDataLimit(dataPle: string | null, dataLimit: string | null, diesPresentacio: number): string | null {
  if (dataLimit) return dataLimit;
  if (!dataPle) return null;
  const d = new Date(dataPle);
  if (isNaN(d.getTime())) return null;
  return new Date(d.getTime() - diesPresentacio * 86_400_000).toISOString();
}

/** «a» + article contret: a el → al, a els → als */
export function ambA(t: string): string {
  return /^els\s/i.test(t) ? `als ${t.slice(4)}` : /^el\s/i.test(t) ? `al ${t.slice(3)}` : `a ${t}`;
}

/** «de» + article contret: de el → del, de els → dels, de l' → de l' */
export function ambDe(t: string): string {
  return /^els\s/i.test(t) ? `dels ${t.slice(4)}` : /^el\s/i.test(t) ? `del ${t.slice(3)}` : /^[aeiouàèéíòóúh]/i.test(t) ? `d'${t}` : `de ${t}`;
}

/** Text complet de la moció en Markdown (el que s'exporta i es copia). */
export function composaTextMocio(m: {
  titol: string;
  tipus: TipusMocio;
  exposicioMotius: string;
  acords: string[];
  trasllats: string[];
  signants: string | null;
  grupsConjunts: string[];
  justificacioUrgencia?: string | null;
  config: Pick<ConfigMocions, "nomOficial" | "formulaPresentacio">;
  data?: Date;
}): string {
  const nom = m.config.nomOficial?.trim();
  // «l'Ajuntament de X» (l'article davant del nom oficial si no el porta)
  const ajuntament = !nom ? "l'Ajuntament" : /^(l'|la |el |els |les )/i.test(nom) ? nom : /^[aeiouàèéíòóúh]/i.test(nom) ? `l'${nom}` : `el ${nom}`;
  const grups = ["el Grup Municipal d'Aliança Catalana", ...m.grupsConjunts.map((g) => `el ${g}`)];
  const presentadors = grups.length > 1 ? `${grups.slice(0, -1).join(", ")} i ${grups[grups.length - 1]}` : grups[0];
  const titolUpper = m.titol.trim().toUpperCase();
  const cap = m.tipus === "URGENCIA" ? "MOCIÓ D'URGÈNCIA" : m.tipus === "INSTITUCIONAL" ? "DECLARACIÓ INSTITUCIONAL" : "MOCIÓ";
  const out: string[] = [];
  out.push(`# ${cap} QUE PRESENTA ${presentadors.toUpperCase()} ${titolUpper.startsWith("PER") || titolUpper.startsWith("SOBRE") || titolUpper.startsWith("DE ") ? "" : "SOBRE "}${titolUpper}`.replace(/\s+/g, " "));
  out.push("");
  out.push(
    m.config.formulaPresentacio?.trim() ||
      `${m.signants?.trim() || "[Nom del regidor/a]"}, en nom ${ambDe(presentadors)} ${ambA(ajuntament)}, d'acord amb el que preveu el Reglament orgànic municipal i l'article 97.3 del ROF, presenta per al seu debat i votació al Ple la següent`
  );
  out.push("");
  out.push(`## ${cap}`);
  out.push("");
  if (m.tipus === "URGENCIA" && m.justificacioUrgencia?.trim()) {
    out.push("### Justificació de la urgència");
    out.push("");
    out.push(m.justificacioUrgencia.trim());
    out.push("");
  }
  out.push("### Exposició de motius");
  out.push("");
  out.push(m.exposicioMotius.trim() || "[Exposició de motius]");
  out.push("");
  out.push(`Per tot això, ${presentadors} proposa${grups.length > 1 ? "en" : ""} al Ple ${ambDe(ajuntament)} l'adopció dels següents`);
  out.push("");
  out.push("### Acords");
  out.push("");
  const acords = [...m.acords.filter((a) => a.trim())];
  const tras = m.trasllats.filter((t) => t.trim());
  if (tras.length) acords.push(`Traslladar aquests acords ${ambA(tras.length > 1 ? `${tras.slice(0, -1).join(", ")} i ${tras[tras.length - 1]}` : tras[0])}.`);
  if (!acords.length) acords.push("[Acords]");
  acords.forEach((a, i) => {
    out.push(`**${ordinal(i)}.–** ${a.trim()}`);
    out.push("");
  });
  const data = (m.data ?? new Date()).toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric" });
  out.push(`${m.config.nomOficial?.replace(/^Ajuntament d(e |')/i, "") || "[Municipi]"}, ${data}`);
  out.push("");
  out.push(m.signants?.trim() || "[Signatura]");
  out.push("Grup Municipal d'Aliança Catalana");
  return out.join("\n");
}

const INFINITIU = /^(instar|demanar|sol·licitar|sollicitar|manifestar|rebutjar|reconèixer|reconeixer|encarregar|crear|aprovar|impulsar|elaborar|declarar|condemnar|donar|expressar|mostrar|comprometre|destinar|incloure|estudiar|adherir|traslladar|exigir|promoure|habilitar|modificar|iniciar|realitzar|fer|dotar|establir|garantir|reclamar|reprovar|retirar|suprimir|ampliar|reforçar|requerir|convocar|publicar|informar|posar|implantar|redactar|revisar|recuperar|defensar|felicitar|agrair|commemorar|denunciar|instituir|adoptar|adoptar|dur|presentar|treballar)\b/i;

/** Comprovacions de forma i de calendari (sense IA). */
export function avisosMocio(m: {
  tipus: TipusMocio;
  estat: EstatMocio;
  titol: string;
  exposicioMotius: string;
  acords: string[];
  justificacioUrgencia: string | null;
  dataLimit: string | null;
  dataPle: string | null;
  signants: string | null;
}, ara: Date = new Date()): string[] {
  const out: string[] = [];
  const acords = m.acords.filter((a) => a.trim());
  if (m.estat === "IDEA") return out;
  if (!m.exposicioMotius.trim()) out.push("Falta l'exposició de motius.");
  else if (m.exposicioMotius.trim().length < 400) out.push("L'exposició de motius és molt curta: afegeix context, dades i marc normatiu.");
  if (!acords.length) out.push("La moció no té cap punt d'acord.");
  acords.forEach((a, i) => {
    if (!INFINITIU.test(a.trim().replace(/^[«"']/, ""))) out.push(`L'acord ${ordinal(i).toLowerCase()} no comença amb un infinitiu (instar, demanar, rebutjar...).`);
    if (a.length > 1200) out.push(`L'acord ${ordinal(i).toLowerCase()} és massa llarg: divideix-lo.`);
  });
  if (acords.length > 10) out.push("Massa acords (més de 10): una moció amb pocs acords concrets és més fàcil d'aprovar.");
  if (m.tipus === "URGENCIA" && !m.justificacioUrgencia?.trim()) out.push("Les mocions d'urgència necessiten una justificació de la urgència (cal majoria absoluta per admetre-la).");
  if (!m.signants?.trim() && ["LLESTA", "PRESENTADA"].includes(m.estat)) out.push("Indica qui signa la moció.");
  if (m.dataLimit && ["ESBORRANY", "EN_REVISIO", "LLESTA"].includes(m.estat)) {
    const dies = Math.ceil((new Date(m.dataLimit).getTime() - ara.getTime()) / 86_400_000);
    if (dies < 0) out.push(m.tipus === "URGENCIA" ? "El termini ordinari ha passat: només es podrà presentar per urgència." : "El termini de registre ja ha passat: caldrà presentar-la per urgència o al ple següent.");
    else if (dies <= 2) out.push(`Queden ${dies} dies per registrar-la.`);
  }
  if (!m.dataPle && ["LLESTA", "PRESENTADA"].includes(m.estat)) out.push("Indica la data del ple.");
  return out;
}
