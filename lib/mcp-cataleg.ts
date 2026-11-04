/**
 * Catàleg de les eines MCP de Clio: per a cada eina, l'ÀMBIT al qual pertany i
 * el tipus d'accés (lectura, escriptura, destructiva). És la font única per a:
 *
 *  - els permisos de les claus MCP i dels accessos OAuth (lib/mcp-permisos.ts);
 *  - les anotacions MCP (readOnlyHint, destructiveHint, openWorldHint) que
 *    l'embolcall comú (lib/mcp-registre.ts) posa a cada eina;
 *  - el filtratge de les eines que veu cada usuari i el catàleg de la UI.
 *
 * Mòdul PUR (sense dependències de servidor): també el fa servir el client.
 * Un test (__tests__/mcp-servidor.test.ts) comprova que cada eina registrada
 * hi és i que no hi ha entrades òrfenes.
 */

export const AMBITS_MCP = [
  "corpus", "drive", "plens", "decrets", "juntes", "preparacio", "reunions", "coneixement", "mocions", "programa", "altaveu", "parlament", "investigacio",
] as const;
export type AmbitMcp = (typeof AMBITS_MCP)[number];

export type AccesEina = "LECTURA" | "ESCRIPTURA";

export interface InfoAmbit {
  id: AmbitMcp;
  label: string;
  descripcio: string;
  /** Els permisos s'apliquen per municipi (slug) */
  municipal: boolean;
  /** Té eines d'escriptura */
  escriptura: boolean;
}

export const INFO_AMBITS: Record<AmbitMcp, InfoAmbit> = {
  corpus: { id: "corpus", label: "Corpus del partit", descripcio: "Intervencions parlamentàries, propostes de resolució i Base de Coneixement general", municipal: false, escriptura: false },
  drive: { id: "drive", label: "Drive", descripcio: "Cercar, navegar i llegir els fitxers als quals tens accés", municipal: false, escriptura: false },
  plens: { id: "plens", label: "Plens municipals", descripcio: "Municipis, plens, transcripcions, actes, anàlisis, compromisos i cercador municipal", municipal: true, escriptura: true },
  decrets: { id: "decrets", label: "Decrets d'alcaldia", descripcio: "Llegir decrets; crear-los, modificar-los i desar-ne l'anàlisi", municipal: true, escriptura: true },
  juntes: { id: "juntes", label: "Junta de Govern Local", descripcio: "Llegir actes; penjar-les, modificar-les i desar-ne l'anàlisi", municipal: true, escriptura: true },
  preparacio: { id: "preparacio", label: "Preparació del ple", descripcio: "Dossiers de preparació, informes i conclusions del ple", municipal: true, escriptura: true },
  reunions: { id: "reunions", label: "Reunions", descripcio: "Reunions del grup: fitxa, recursos, àudio, transcripció, anàlisi prèvia i conclusions (contingut sensible)", municipal: true, escriptura: true },
  coneixement: { id: "coneixement", label: "Base de Coneixement municipal", descripcio: "Textos de referència i arxiu de mocions del municipi", municipal: true, escriptura: true },
  mocions: { id: "mocions", label: "Preparador de mocions", descripcio: "Mocions en preparació: redacció, anàlisi i exportació", municipal: true, escriptura: true },
  programa: { id: "programa", label: "Programa electoral", descripcio: "Programes, punts, elements i text definitiu", municipal: true, escriptura: true },
  altaveu: { id: "altaveu", label: "Altaveu (vídeo)", descripcio: "Projectes de vídeo, recursos, edició i exportació", municipal: false, escriptura: true },
  parlament: { id: "parlament", label: "Parlament", descripcio: "Sessions transcrites, anàlisis i seguiment dels espais parlamentaris", municipal: false, escriptura: true },
  investigacio: { id: "investigacio", label: "Investigació", descripcio: "Vinculacions societàries (datoscif/BORME): grafs, rastrejos i marques", municipal: false, escriptura: true },
};

export interface InfoEina {
  ambit: AmbitMcp;
  acces: AccesEina;
  /** Substitueix o elimina dades existents (el client hauria de demanar confirmació) */
  destructiva?: boolean;
  /** Consulta serveis externs (p. ex. datoscif) */
  externa?: boolean;
  /** Clau de permís de Clio, si no és la de l'àmbit (p. ex. decrets.analisi) */
  permis?: string;
  /** Àmbit efectiu segons els arguments (eines que serveixen diversos àmbits) */
  ambitSegons?: { arg: string; valors: Record<string, AmbitMcp> };
  /** Eina auxiliar de pujada de fitxers: disponible amb qualsevol àmbit d'escriptura */
  pujada?: true;
  /** Només per als administradors de Clio */
  nomesAdmin?: true;
}

const L = (ambit: AmbitMcp, extra: Partial<InfoEina> = {}): InfoEina => ({ ambit, acces: "LECTURA", ...extra });
const E = (ambit: AmbitMcp, extra: Partial<InfoEina> = {}): InfoEina => ({ ambit, acces: "ESCRIPTURA", ...extra });

export const CATALEG_EINES: Record<string, InfoEina> = {
  // ─── Corpus i Drive ──────────────────────────────────────────────────────
  cerca_intervencions: L("corpus"),
  cerca_base_coneixement: L("corpus"),
  obtenir_document: L("corpus"),
  llistar_temes: L("corpus"),
  cerca_arxius: L("drive"),
  llistar_carpeta: L("drive"),

  // ─── Plens municipals ───────────────────────────────────────────────────
  llistar_municipis: L("plens"),
  obtenir_municipi: L("plens"),
  obtenir_ple: L("plens"),
  obtenir_document_ple: L("plens"),
  obtenir_analisis: L("plens"),
  cerca_plens: L("plens"),
  llistar_compromisos: L("plens"),
  cerca_municipal: L("plens"),
  enviar_analisi: E("plens", { nomesAdmin: true }),
  obtenir_perfils_regidor: L("plens"),
  llancar_perfil_regidor: E("plens", { permis: "permisos" }),
  obtenir_context_perfil_regidor: L("plens", { permis: "permisos" }),
  enviar_perfil_regidor: E("plens", { permis: "permisos" }),
  actualitzar_perfil_regidor: E("plens", { permis: "permisos", destructiva: true }),

  // ─── Pujades per parts ──────────────────────────────────────────────────
  iniciar_pujada: E("decrets", { pujada: true }),
  pujar_part: E("decrets", { pujada: true }),
  estat_pujada: L("decrets", { pujada: true }),

  // ─── Decrets ────────────────────────────────────────────────────────────
  llistar_decrets: L("decrets"),
  obtenir_decret: L("decrets"),
  crear_decret: E("decrets"),
  actualitzar_decret: E("decrets", { destructiva: true }),
  enviar_analisi_decret: E("decrets", { destructiva: true, permis: "decrets.analisi" }),
  analitzar_ia_clio: E("decrets", { ambitSegons: { arg: "tipus", valors: { DECRET: "decrets", JUNTA: "juntes" } } }),

  // ─── Junta de Govern ────────────────────────────────────────────────────
  llistar_juntes: L("juntes"),
  obtenir_junta: L("juntes"),
  penjar_junta: E("juntes"),
  actualitzar_junta: E("juntes", { destructiva: true }),
  enviar_analisi_junta: E("juntes", { destructiva: true }),

  // ─── Preparació del ple ─────────────────────────────────────────────────
  llistar_preparacions: L("preparacio"),
  obtenir_preparacio: L("preparacio"),
  obtenir_conclusions: L("preparacio"),
  afegir_materials_preparacio: E("preparacio"),
  enviar_preparacio: E("preparacio"),
  enviar_conclusions: E("preparacio"),

  // ─── Base de Coneixement municipal ──────────────────────────────────────
  resum_coneixement_municipi: L("coneixement"),
  cerca_coneixement_municipi: L("coneixement"),
  llistar_textos_coneixement: L("coneixement"),
  obtenir_text_coneixement: L("coneixement"),
  llistar_mocions_arxiu: L("coneixement"),
  obtenir_mocio_arxiu: L("coneixement"),
  extreure_metadades_mocio: L("coneixement"),
  afegir_text_coneixement: E("coneixement"),
  actualitzar_text_coneixement: E("coneixement", { destructiva: true }),
  afegir_mocio_arxiu: E("coneixement"),
  actualitzar_mocio_arxiu: E("coneixement", { destructiva: true }),
  adjuntar_original_coneixement: E("coneixement", { destructiva: true }),

  // ─── Preparador de mocions ──────────────────────────────────────────────
  llistar_mocions: L("mocions"),
  obtenir_mocio: L("mocions"),
  crear_mocio: E("mocions"),
  actualitzar_mocio: E("mocions", { destructiva: true }),
  adjuntar_context_mocio: E("mocions"),
  vincular_context_mocio: E("mocions"),
  desar_redaccio_mocio: E("mocions"),
  desar_analisi_mocio: E("mocions"),
  generar_mocio_ia: E("mocions"),
  exportar_mocio: E("mocions"),
  arxivar_mocio: E("mocions"),
  configurar_mocions: E("mocions", { destructiva: true }),

  // ─── Programa electoral ─────────────────────────────────────────────────
  llistar_reunions: L("reunions"),
  obtenir_reunio: L("reunions"),
  obtenir_dossier_reunio: L("reunions"),
  obtenir_transcripcio_reunio: L("reunions"),
  crear_reunio: E("reunions"),
  actualitzar_reunio: E("reunions", { destructiva: true }),
  afegir_recursos_reunio: E("reunions"),
  adjuntar_audio_reunio: E("reunions"),
  transcriure_reunio: E("reunions", { destructiva: true }),
  assignar_parlants_reunio: E("reunions", { destructiva: true }),
  corregir_transcripcio_reunio: E("reunions", { destructiva: true }),
  enviar_analisi_previa: E("reunions"),
  enviar_conclusions_reunio: E("reunions"),
  llistar_programes: L("programa"),
  obtenir_programa: L("programa"),
  obtenir_punt: L("programa"),
  cerca_programa: L("programa"),
  generar_document_programa: L("programa"),
  crear_punt: E("programa"),
  actualitzar_punt: E("programa", { destructiva: true }),
  afegir_element: E("programa"),
  afegir_idees: E("programa"),
  afegir_mesura: E("programa"),
  afegir_acta: E("programa"),
  vincular_contingut: E("programa"),
  actualitzar_element: E("programa", { destructiva: true }),
  afegir_comentari: E("programa"),
  desar_text_definitiu: E("programa", { destructiva: true }),
  canviar_estat_punt: E("programa"),

  // ─── Altaveu ────────────────────────────────────────────────────────────
  llistar_projectes_altaveu: L("altaveu"),
  obtenir_projecte_altaveu: L("altaveu"),
  llistar_recursos_altaveu: L("altaveu"),
  cataleg_altaveu: L("altaveu"),
  transcripcio_altaveu: L("altaveu"),
  cercar_paraula_altaveu: L("altaveu"),
  cercar_moments_plens_altaveu: L("altaveu"),
  suggerir_clips_ple: L("altaveu"),
  estat_exportacions_altaveu: L("altaveu"),
  llistar_propostes_altaveu: L("altaveu"),
  editar_projecte_altaveu: E("altaveu", { destructiva: true }),
  aplicar_edicio_altaveu: E("altaveu", { destructiva: true }),
  crear_projecte_altaveu: E("altaveu"),
  afegir_recurs_altaveu: E("altaveu"),
  exportar_projecte_altaveu: E("altaveu"),
  proposar_video_altaveu: E("altaveu"),

  // ─── Parlament ──────────────────────────────────────────────────────────
  parlament_llistar_espais: L("parlament"),
  parlament_llistar_sessions_transcrites: L("parlament"),
  parlament_obtenir_sessio_analisi: L("parlament"),
  parlament_obtenir_analisis: L("parlament"),
  parlament_obtenir_transversal: L("parlament"),
  parlament_obtenir_seguiment: L("parlament"),
  parlament_enviar_analisi: E("parlament"),

  // ─── Investigació ───────────────────────────────────────────────────────
  investigacio_llistar: L("investigacio"),
  investigacio_obtenir: L("investigacio"),
  investigacio_estat_rastreig: L("investigacio"),
  investigacio_obtenir_graf: L("investigacio"),
  investigacio_cercar_datoscif: L("investigacio", { externa: true }),
  investigacio_cercar_entitats: L("investigacio"),
  investigacio_obtenir_entitat: L("investigacio"),
  investigacio_cronologia: L("investigacio"),
  investigacio_cami_mes_curt: L("investigacio"),
  investigacio_consellers_comuns: L("investigacio"),
  investigacio_centralitat: L("investigacio"),
  investigacio_comunitats: L("investigacio"),
  investigacio_senyals_risc: L("investigacio"),
  investigacio_llistar_duplicats: L("investigacio"),
  investigacio_llistar_marques: L("investigacio"),
  investigacio_llistes_referencia: L("investigacio"),
  investigacio_encreuar_llistes: L("investigacio"),
  investigacio_exportar: L("investigacio"),
  investigacio_crear: E("investigacio", { externa: true }),
  investigacio_editar: E("investigacio"),
  investigacio_iniciar_rastreig: E("investigacio", { externa: true }),
  investigacio_aturar_rastreig: E("investigacio"),
  investigacio_afegir_entitats: E("investigacio", { externa: true }),
  investigacio_enriquir_entitat: E("investigacio", { externa: true }),
  investigacio_fusionar: E("investigacio"),
  investigacio_separar: E("investigacio"),
  investigacio_rebutjar_duplicat: E("investigacio"),
  investigacio_recalcular_duplicats: E("investigacio"),
  investigacio_marcar: E("investigacio"),
  investigacio_treure_marca: E("investigacio"),
  investigacio_ocultar: E("investigacio"),
  investigacio_importar_llista: E("investigacio", { permis: "investigacio.llistes" }),
  investigacio_marcar_coincidencies: E("investigacio"),
};

/** Prompts MCP: àmbit que cal tenir (com a mínim de lectura) perquè es mostrin. */
export const CATALEG_PROMPTS: Record<string, AmbitMcp> = {
  analitzar_ple: "plens",
  preparar_ple: "preparacio",
  fiscalitzar_decrets: "decrets",
  analitzar_junta: "juntes",
  redactar_mocio: "mocions",
  preparar_reunio: "reunions",
  concloure_reunio: "reunions",
  desenvolupar_punt: "programa",
  preparar_debat: "programa",
};

/** Eines d'un àmbit, ordenades per tipus d'accés (per a la UI). */
export function einesDeAmbit(ambit: AmbitMcp): Array<{ nom: string } & InfoEina> {
  return Object.entries(CATALEG_EINES)
    .filter(([, e]) => e.ambit === ambit && !e.pujada)
    .map(([nom, e]) => ({ nom, ...e }))
    .sort((a, b) => (a.acces === b.acces ? a.nom.localeCompare(b.nom) : a.acces === "LECTURA" ? -1 : 1));
}

/** Anotacions MCP que corresponen a una eina del catàleg. */
export function anotacionsEina(e: InfoEina): { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint: boolean } {
  return e.acces === "LECTURA"
    ? { readOnlyHint: true, openWorldHint: !!e.externa }
    : { readOnlyHint: false, destructiveHint: !!e.destructiva, openWorldHint: !!e.externa };
}
