/**
 * CONTRACTE_PERMISOS_LLEST
 *
 * Contracte del sistema de permisos i rols dels espais parlamentaris (v2).
 * Font única de veritat compartida entre el backend (lib/parlament-permisos-motor.ts,
 * lib/parlament-espai-access.ts, rutes /api/parlament/espais/[slug]/...) i la UI
 * (components/parlament/permisos/**).
 *
 * TS pur, sense dependències (s'importa des del client). Des que porta la marca
 * de dalt, NOMÉS s'hi fan canvis additius (claus noves, camps opcionals nous).
 *
 * ── Model ────────────────────────────────────────────────────────────────────
 *  Àrea → Funcionalitat → Acció.
 *  - Cada funcionalitat té un NIVELL (CAP < VEURE < EDITAR < GESTIONAR, només
 *    els que declara `nivells`). Un nivell concedeix totes les accions amb
 *    `nivellMinim` ≤ nivell.
 *  - Un rol pot afegir excepcions per acció (PERMET / DENEGA) sobre el nivell.
 *  - Un membre pot tenir diversos rols (unió) i excepcions pròpies
 *    (overrides). Qualsevol DENEGA explícit guanya sempre.
 *  - Àmbits: un rol assignat, un membre o un override es poden restringir a uns
 *    òrgans (codi de ParlamentOrgan: comissions, Ple...) i/o tipologies
 *    d'iniciativa ("250", "314"...). Només afecten les funcionalitats `abast`.
 *  - Vigència temporal (validDesde/validFins) del membre, de cada rol assignat i
 *    de cada override. Membres suspesos: sense accés.
 *  - MASTER: tot sempre. Administrador de Clio: gestió completa de l'espai
 *    (membres, rols, configuració, auditoria, sincronització) però no el
 *    contingut si no n'és membre.
 *  - Si una funcionalitat té acció `<f>.veure` i no està permesa, cap altra
 *    acció de la funcionalitat ho està (regla PARE).
 *
 * ── Compatibilitat ───────────────────────────────────────────────────────────
 *  Els rols antics guarden { clau: "NONE" | "VIEW" | "EDIT" } (claus de
 *  lib/parlament-espai-permissions.ts). Es normalitzen en llegir:
 *  NONE→CAP, VIEW→VEURE, EDIT→nivell màxim de la funcionalitat (excepte el
 *  tauler: EDIT→EDITAR, i "tauler.sprints": EDIT el puja a GESTIONAR).
 *  El format nou és PermisosRolV2 ({ v: 2, ... }).
 */

// ─── Nivells ──────────────────────────────────────────────────────────────────

export type NivellPermis = "CAP" | "VEURE" | "EDITAR" | "GESTIONAR";

export const NIVELLS: readonly NivellPermis[] = ["CAP", "VEURE", "EDITAR", "GESTIONAR"] as const;

export const NIVELL_ORDRE: Record<NivellPermis, number> = { CAP: 0, VEURE: 1, EDITAR: 2, GESTIONAR: 3 };

export const NIVELL_INFO: Record<NivellPermis, { label: string; descripcio: string; icona: string }> = {
  CAP: { label: "Cap", descripcio: "Sense accés", icona: "Ban" },
  VEURE: { label: "Veure", descripcio: "Consulta, sense canvis", icona: "Eye" },
  EDITAR: { label: "Editar", descripcio: "Crear i modificar contingut", icona: "Pencil" },
  GESTIONAR: { label: "Gestionar", descripcio: "Control complet, inclòs esborrar i configurar", icona: "ShieldCheck" },
};

export function esNivellPermis(v: unknown): v is NivellPermis {
  return typeof v === "string" && (NIVELLS as readonly string[]).includes(v);
}

// ─── Catàleg ──────────────────────────────────────────────────────────────────

/** Dimensions d'àmbit que pot tenir una funcionalitat. */
export type DimensioAmbit = "organ" | "tipologia";

export interface AccioDef {
  /** Clau global "<funcionalitat>.<acció>" (p. ex. "iniciatives.seguir") */
  clau: string;
  label: string;
  descripcio: string;
  /** Nom d'icona de lucide-react */
  icona: string;
  /** Nivell mínim de la funcionalitat que la concedeix */
  nivellMinim: Exclude<NivellPermis, "CAP">;
  /** Dades personals o confidencials: la UI ho destaca */
  sensible?: boolean;
}

export interface FuncionalitatDef {
  clau: string;
  label: string;
  descripcio: string;
  icona: string;
  /** Nivells seleccionables, en ordre creixent (sempre comença per CAP) */
  nivells: NivellPermis[];
  accions: AccioDef[];
  /** Dimensions d'àmbit que s'hi apliquen (si no n'hi ha, els àmbits s'ignoren) */
  abast?: DimensioAmbit[];
  /** Encara no construïda: es pot configurar però no té efecte visible */
  properament?: boolean;
  sensible?: boolean;
}

export interface AreaDef {
  clau: string;
  label: string;
  descripcio: string;
  icona: string;
  funcionalitats: FuncionalitatDef[];
}

const V = "VEURE" as const;
const E = "EDITAR" as const;
const G = "GESTIONAR" as const;

function acc(f: string, a: string, label: string, nivellMinim: AccioDef["nivellMinim"], descripcio: string, icona: string, sensible?: boolean): AccioDef {
  return { clau: `${f}.${a}`, label, nivellMinim, descripcio, icona, ...(sensible ? { sensible } : {}) };
}

export const PERMISOS_CATALEG: AreaDef[] = [
  {
    clau: "activitat",
    label: "Activitat parlamentària",
    descripcio: "Composició, agenda, plens, comissions, iniciatives i control al Govern",
    icona: "Landmark",
    funcionalitats: [
      {
        clau: "composicio",
        label: "Composició del Parlament",
        descripcio: "Grups parlamentaris i diputats de la legislatura",
        icona: "Users",
        nivells: ["CAP", V, E, G],
        accions: [
          acc("composicio", "veure", "Veure la composició", V, "Grups i diputats de la legislatura", "Eye"),
          acc("composicio", "importar", "Importar", E, "Importar la composició des de JSON/CSV o parlament.cat", "Upload"),
          acc("composicio", "editar", "Editar", E, "Marcar grups propis o de govern i corregir dades", "Pencil"),
          acc("composicio", "esborrar", "Esborrar", G, "Esborrar la composició importada", "Trash2"),
        ],
      },
      {
        clau: "agenda",
        label: "Agenda parlamentària",
        descripcio: "Calendari de sessions convocades del Ple, les comissions i la resta d'òrgans",
        icona: "CalendarDays",
        nivells: ["CAP", V],
        abast: ["organ"],
        accions: [acc("agenda", "veure", "Veure l'agenda", V, "Sessions convocades i ordre del dia", "Eye")],
      },
      {
        clau: "plens",
        label: "Sessions plenàries",
        descripcio: "Ordre del dia, acords, DSPC, transcripcions i vídeos del Ple",
        icona: "Landmark",
        nivells: ["CAP", V, E, G],
        accions: [
          acc("plens", "veure", "Veure els plens", V, "Sessions, acords, transcripcions i vídeos", "Eye"),
          acc("plens", "exportar", "Exportar", V, "Descarregar ordres del dia, acords i transcripcions", "Download"),
          acc("plens", "anotar", "Preparar i anotar", E, "Preparar els plens i afegir-hi anotacions", "NotebookPen"),
          acc("plens", "analitzar", "Analitzar amb IA", G, "Llançar l'anàlisi IA dels plens (també la transversal i el seguiment de compromisos), acceptar-ne o rebutjar-ne les propostes i actualitzar els compromisos; també via MCP", "Sparkles"),
        ],
      },
      {
        clau: "comissions",
        label: "Comissions i òrgans",
        descripcio: "Comissions i altres òrgans: composició, sessions, acords i vídeos",
        icona: "UsersRound",
        nivells: ["CAP", V, E, G],
        abast: ["organ"],
        accions: [
          acc("comissions", "veure", "Veure les comissions", V, "Composició, sessions, acords i vídeos", "Eye"),
          acc("comissions", "exportar", "Exportar", V, "Descarregar ordres del dia, acords i transcripcions", "Download"),
          acc("comissions", "anotar", "Preparar i anotar", E, "Preparar les sessions i afegir-hi anotacions", "NotebookPen"),
          acc("comissions", "analitzar", "Analitzar amb IA", G, "Llançar l'anàlisi IA de les sessions de comissió i acceptar-ne o rebutjar-ne les propostes; també via MCP", "Sparkles"),
        ],
      },
      {
        clau: "iniciatives",
        label: "Iniciatives",
        descripcio: "Radar de les iniciatives de la legislatura i la seva tramitació",
        icona: "FileText",
        nivells: ["CAP", V, E, G],
        abast: ["organ", "tipologia"],
        accions: [
          acc("iniciatives", "veure", "Veure les iniciatives", V, "Radar, fitxes i tràmits", "Eye"),
          acc("iniciatives", "exportar", "Exportar", V, "Descarregar llistats d'iniciatives (CSV)", "Download"),
          acc("iniciatives", "seguir", "Seguir", E, "Marcar iniciatives com a seguides (terminis automàtics)", "Star"),
          acc("iniciatives", "notes", "Notes de l'equip", E, "Afegir i editar les notes compartides d'una iniciativa", "StickyNote"),
          acc("iniciatives", "actualitzar", "Actualitzar des de parlament.cat", E, "Tornar a llegir la fitxa i els tràmits", "RefreshCw"),
          acc("iniciatives", "editar_metadades", "Editar metadades", G, "Corregir tipologia, òrgan, proponents i estat", "PencilRuler"),
        ],
      },
      {
        clau: "tramitacio",
        label: "Tramitació i terminis",
        descripcio: "Seguiment de terminis i estats de tramitació (esmenes, ponències, votacions)",
        icona: "Timer",
        nivells: ["CAP", V, E],
        abast: ["organ", "tipologia"],
        properament: true,
        accions: [
          acc("tramitacio", "veure", "Veure terminis", V, "Terminis i estats de tramitació", "Eye"),
          acc("tramitacio", "editar", "Gestionar terminis", E, "Crear, ajustar i tancar terminis", "Pencil"),
        ],
      },
      {
        clau: "govern",
        label: "Control al Govern",
        descripcio: "Acció del Govern, respostes a preguntes i compromisos",
        icona: "Building2",
        nivells: ["CAP", V, E],
        properament: true,
        accions: [
          acc("govern", "veure", "Veure", V, "Respostes, compromisos i intervencions del Govern", "Eye"),
          acc("govern", "editar", "Editar", E, "Anotar i fer el seguiment dels compromisos", "Pencil"),
        ],
      },
      {
        clau: "preparacio",
        label: "Preparació de sessions",
        descripcio: "Informes i dossiers per preparar plens i comissions",
        icona: "NotebookPen",
        nivells: ["CAP", V, E],
        abast: ["organ"],
        properament: true,
        accions: [
          acc("preparacio", "veure", "Veure preparacions", V, "Informes i dossiers de preparació", "Eye"),
          acc("preparacio", "editar", "Preparar", E, "Crear i editar preparacions", "Pencil"),
        ],
      },
      {
        clau: "cerca",
        label: "Cerca",
        descripcio: "Cercador transversal de tot el contingut de l'espai",
        icona: "Search",
        nivells: ["CAP", V],
        accions: [acc("cerca", "veure", "Cercar", V, "Cerca transversal a l'espai (només el contingut que el membre pot veure)", "Search")],
      },
    ],
  },
  {
    clau: "treball",
    label: "Treball en equip",
    descripcio: "Tauler kanban, backlog i sprints",
    icona: "KanbanSquare",
    funcionalitats: [
      {
        clau: "tauler",
        label: "Tauler i sprints",
        descripcio: "Tauler kanban, backlog, sprints, targetes, subtasques i comentaris",
        icona: "KanbanSquare",
        nivells: ["CAP", V, E, G],
        accions: [
          acc("tauler", "veure", "Veure el tauler", V, "Tauler, backlog, sprints i arxivades", "Eye"),
          acc("tauler", "crear", "Crear targetes", E, "Crear i duplicar targetes i subtasques", "Plus"),
          acc("tauler", "editar", "Editar targetes", E, "Editar targetes, subtasques i convertir-les", "Pencil"),
          acc("tauler", "moure", "Moure targetes", E, "Moure targetes entre columnes i sprints (també en lot)", "Move"),
          acc("tauler", "assignar", "Assignar", E, "Assignar targetes a membres", "UserPlus"),
          acc("tauler", "comentar", "Comentar", E, "Afegir comentaris a les targetes", "MessageSquare"),
          acc("tauler", "esborrar", "Esborrar targetes", E, "Esborrar targetes i subtasques", "Trash2"),
          acc("tauler", "moderar", "Moderar comentaris", G, "Esborrar comentaris d'altres membres", "ShieldAlert"),
          acc("tauler", "gestionar_sprints", "Gestionar sprints", G, "Crear, iniciar, tancar i esborrar sprints", "Flag"),
          acc("tauler", "configurar_columnes", "Configurar columnes", G, "Crear, reordenar i esborrar columnes del tauler", "Columns3"),
        ],
      },
    ],
  },
  {
    clau: "intelligencia",
    label: "IA i integracions",
    descripcio: "Anàlisis amb IA i accés des d'assistents externs (MCP)",
    icona: "Sparkles",
    funcionalitats: [
      {
        clau: "ia",
        label: "Intel·ligència artificial",
        descripcio: "Anàlisis, resums i xat d'IA sobre el contingut de l'espai",
        icona: "Sparkles",
        nivells: ["CAP", V, E],
        properament: true,
        accions: [
          acc("ia", "veure", "Veure anàlisis", V, "Consultar les anàlisis i resums generats", "Eye"),
          acc("ia", "executar", "Llançar anàlisis i xat", E, "Generar anàlisis i fer servir el xat d'IA (consumeix crèdits)", "Wand2"),
        ],
      },
      {
        clau: "mcp",
        label: "Accés MCP",
        descripcio: "Consultar l'espai des d'assistents externs (Claude, etc.) via MCP",
        icona: "Plug",
        nivells: ["CAP", V, E],
        properament: true,
        accions: [
          acc("mcp", "consultar", "Consultar via MCP", V, "Llegir el contingut de l'espai des d'un assistent extern", "PlugZap"),
          acc("mcp", "escriure", "Escriure via MCP", E, "Crear targetes i notes des d'un assistent extern", "Pencil"),
        ],
      },
    ],
  },
  {
    clau: "sensibles",
    label: "Dades sensibles",
    descripcio: "Informació confidencial o personal: només per a qui la necessita",
    icona: "ShieldAlert",
    funcionalitats: [
      {
        clau: "notes_privades",
        label: "Notes privades",
        descripcio: "Notes confidencials del grup (estratègia, negociacions)",
        icona: "Lock",
        nivells: ["CAP", V, E],
        sensible: true,
        properament: true,
        accions: [
          acc("notes_privades", "veure", "Veure notes privades", V, "Llegir les notes confidencials", "Eye", true),
          acc("notes_privades", "editar", "Editar notes privades", E, "Crear i editar notes confidencials", "Pencil", true),
        ],
      },
      {
        clau: "contactes",
        label: "Contactes personals de diputats",
        descripcio: "Telèfons, correus personals i altres dades de contacte no públiques",
        icona: "Contact",
        nivells: ["CAP", V, E],
        sensible: true,
        properament: true,
        accions: [
          acc("contactes", "veure", "Veure contactes", V, "Consultar dades de contacte personals", "Eye", true),
          acc("contactes", "editar", "Editar contactes", E, "Afegir i modificar dades de contacte personals", "Pencil", true),
        ],
      },
    ],
  },
  {
    clau: "gestio",
    label: "Gestió de l'espai",
    descripcio: "Membres, rols, sincronització, configuració i auditoria",
    icona: "Settings",
    funcionalitats: [
      {
        clau: "membres",
        label: "Membres",
        descripcio: "Qui té accés a l'espai, amb quins rols, àmbits i vigència",
        icona: "Users",
        nivells: ["CAP", V, E, G],
        accions: [
          acc("membres", "veure", "Veure membres", V, "Llista de membres, rols i càrrecs", "Eye"),
          acc("membres", "veure_contacte", "Veure correus", E, "Correu electrònic dels membres", "Mail", true),
          acc("membres", "afegir", "Afegir membres", E, "Donar accés a usuaris de Clio", "UserPlus"),
          acc("membres", "editar", "Editar membres", E, "Canviar rols, càrrec, àmbit i vigència", "UserCog"),
          acc("membres", "treure", "Treure membres", E, "Retirar l'accés a l'espai", "UserMinus"),
          acc("membres", "suspendre", "Suspendre", G, "Suspendre i reactivar membres", "UserX"),
          acc("membres", "excepcions", "Excepcions de permisos", G, "Concedir o denegar permisos concrets a un membre", "SlidersHorizontal"),
        ],
      },
      {
        clau: "rols",
        label: "Rols i permisos",
        descripcio: "Rols de l'espai i els seus permisos",
        icona: "ShieldCheck",
        nivells: ["CAP", V, G],
        accions: [
          acc("rols", "veure", "Veure rols", V, "Rols, permisos i explicació dels permisos efectius", "Eye"),
          acc("rols", "exportar", "Exportar la matriu", V, "Descarregar la matriu de permisos (CSV/JSON)", "Download"),
          acc("rols", "simular", "Veure com", V, "Previsualitzar l'espai amb els permisos d'un rol o membre", "ScanEye"),
          acc("rols", "crear", "Crear rols", G, "Crear rols nous, des de zero, plantilla o clonant-ne un", "Plus"),
          acc("rols", "editar", "Editar rols", G, "Canviar nom, descripció, color, prioritat i permisos", "Pencil"),
          acc("rols", "esborrar", "Esborrar rols", G, "Eliminar rols (reassignant-ne els membres)", "Trash2"),
        ],
      },
      {
        clau: "sincronitzacio",
        label: "Sincronització",
        descripcio: "Fonts de dades de parlament.cat",
        icona: "RefreshCw",
        nivells: ["CAP", V, E, G],
        accions: [
          acc("sincronitzacio", "veure", "Veure estat", V, "Estat i historial de les sincronitzacions", "Eye"),
          acc("sincronitzacio", "executar", "Executar", E, "Llançar sincronitzacions a mà", "Play"),
          acc("sincronitzacio", "cancellar", "Cancel·lar", E, "Aturar una sincronització en curs", "CircleStop"),
          acc("sincronitzacio", "configurar", "Configurar", G, "Sincronització automàtica i terminis", "Settings2"),
        ],
      },
      {
        clau: "configuracio",
        label: "Configuració",
        descripcio: "Dades de l'espai i model d'IA",
        icona: "Settings",
        nivells: ["CAP", V, E, G],
        accions: [
          acc("configuracio", "veure", "Veure", V, "Dades i configuració de l'espai", "Eye"),
          acc("configuracio", "editar", "Editar dades", E, "Nom, legislatura, descripció i grup propi", "Pencil"),
          acc("configuracio", "ia", "Model d'IA", E, "Triar el proveïdor d'IA de les anàlisis i la preparació", "Cpu"),
          acc("configuracio", "activar", "Activar / desactivar", G, "Activar o desactivar l'espai", "Power"),
          acc("configuracio", "indexar", "Índex de cerca", G, "Generar els embeddings i reindexar el cercador", "DatabaseZap"),
          acc("configuracio", "dades_brutes", "Dades brutes", G, "Consultar i descarregar l'arxiu en brut de parlament.cat", "Archive"),
          acc("configuracio", "transcripcio_ia", "Transcripció amb IA", G, "Transcriure tots els plens i comissions amb IA (WhisperX), corregir i identificar parlants amb Qwen i triar la versió vigent", "AudioLines"),
        ],
      },
      {
        clau: "auditoria",
        label: "Auditoria",
        descripcio: "Registre d'auditoria de l'espai (qui ha fet què, quan i des d'on)",
        icona: "ScrollText",
        nivells: ["CAP", V],
        accions: [
          acc("auditoria", "veure", "Veure el registre", V, "Consultar l'auditoria de l'espai", "Eye"),
          acc("auditoria", "exportar", "Exportar", V, "Descarregar el registre (CSV)", "Download", true),
        ],
      },
    ],
  },
];

export const FUNCIONALITATS: FuncionalitatDef[] = PERMISOS_CATALEG.flatMap((a) => a.funcionalitats);
export const FUNCIONALITAT_PER_CLAU: Record<string, FuncionalitatDef> = Object.fromEntries(FUNCIONALITATS.map((f) => [f.clau, f]));
export const ACCIONS: AccioDef[] = FUNCIONALITATS.flatMap((f) => f.accions);
export const ACCIO_PER_CLAU: Record<string, AccioDef> = Object.fromEntries(ACCIONS.map((a) => [a.clau, a]));
/** Àrea de cada funcionalitat */
export const AREA_DE_FUNCIONALITAT: Record<string, string> = Object.fromEntries(
  PERMISOS_CATALEG.flatMap((a) => a.funcionalitats.map((f) => [f.clau, a.clau]))
);

export function esAccio(v: unknown): v is string {
  return typeof v === "string" && v in ACCIO_PER_CLAU;
}
export function esFuncionalitat(v: unknown): v is string {
  return typeof v === "string" && v in FUNCIONALITAT_PER_CLAU;
}
/** "iniciatives.seguir" → "iniciatives" */
export function funcionalitatDe(accio: string): string {
  const i = accio.indexOf(".");
  return i < 0 ? accio : accio.slice(0, i);
}

// ─── Permisos d'un rol ────────────────────────────────────────────────────────

export type EfecteExcepcio = "PERMET" | "DENEGA";

/** Format guardat a ParlamentRol.permisos (v2). */
export interface PermisosRolV2 {
  v: 2;
  /** Nivell per funcionalitat (absent = CAP) */
  nivells: Record<string, NivellPermis>;
  /** Excepcions per acció sobre el nivell (opcional) */
  accions?: Record<string, EfecteExcepcio>;
}

// ─── Àmbits ───────────────────────────────────────────────────────────────────

/** Restricció d'abast. Llista buida o absent = sense restricció en aquella dimensió. */
export interface Ambit {
  /** Codis d'òrgan (ParlamentOrgan.codi: "46" Ple, comissions...) */
  organs?: string[];
  /** Prefixos de tipologia d'iniciativa ("250", "314"...) */
  tipologies?: string[];
}

/** Àmbit efectiu d'una acció permesa. `null` a organs/tipologies = tots. */
export interface AmbitEfectiu {
  organs: string[] | null;
  tipologies: string[] | null;
  /** Exclosos per una denegació amb àmbit */
  organsExclosos: string[];
  tipologiesExcloses: string[];
}

/** Context opcional d'una comprovació (l'objecte concret sobre el qual s'actua). */
export interface ContextPermis {
  /** Codi(s) d'òrgan de l'objecte (es comprova si algun hi encaixa: codi, sigla...) */
  organ?: string | string[] | null;
  tipologia?: string | null;
}

// ─── Plantilles de rol ────────────────────────────────────────────────────────

export type ColorRol = "slate" | "blue" | "indigo" | "violet" | "emerald" | "teal" | "amber" | "orange" | "rose" | "cyan";
export const COLORS_ROL: readonly ColorRol[] = ["slate", "blue", "indigo", "violet", "emerald", "teal", "amber", "orange", "rose", "cyan"];

export interface PlantillaRol {
  clau: string;
  nom: string;
  descripcio: string;
  color: ColorRol;
  /** Més alt = més rellevant (ordre de la llista i rol principal del membre) */
  prioritat: number;
  icona: string;
  permisos: PermisosRolV2;
  /** Pensat per restringir-lo a uns òrgans/tipologies en assignar-lo */
  suggereixAmbit?: DimensioAmbit[];
}

// ─── DTO de l'API ─────────────────────────────────────────────────────────────

export interface RolDTO {
  id: string;
  nom: string;
  descripcio: string | null;
  color: ColorRol | null;
  prioritat: number;
  /** Rol de sistema (Administrador): protegit, no editable ni esborrable */
  sistema: boolean;
  plantilla: string | null;
  /** Permisos normalitzats (sempre v2, encara que el JSON guardat sigui antic) */
  permisos: PermisosRolV2;
  /** Accions efectives que concedeix (amb regla PARE aplicada) */
  accionsPermeses: string[];
  /** Membres que el tenen assignat (vigent o no) */
  numMembres: number;
  /** L'usuari actual el pot editar/esborrar/assignar (guarda d'escalada) */
  potEditar: boolean;
  potEsborrar: boolean;
  potAssignar: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AssignacioRolDTO {
  /** id de ParlamentMembreRol (null per al rol principal heretat sense fila) */
  id: string | null;
  rolId: string;
  rolNom: string;
  rolColor: ColorRol | null;
  ambit: Ambit | null;
  validDesde: string | null;
  validFins: string | null;
  /** Dins de vigència ara mateix */
  vigent: boolean;
}

export interface OverrideDTO {
  id: string;
  /** Clau d'acció ("iniciatives.seguir") o de funcionalitat ("iniciatives") */
  clau: string;
  efecte: EfecteExcepcio;
  /** Només per a claus de funcionalitat: PERMET concedeix fins a aquest nivell; DENEGA limita a aquest nivell */
  nivell: NivellPermis | null;
  ambit: Ambit | null;
  validDesde: string | null;
  validFins: string | null;
  motiu: string | null;
  vigent: boolean;
  creatPer: { id: string; nom: string | null } | null;
  createdAt: string;
}

export interface MembreDTO {
  id: string;
  user: { id: string; nom: string | null; email: string | null; imatge?: string | null };
  carrec: string;
  /** Rol principal (el de més prioritat; compatibilitat) */
  rolId: string;
  rolNom: string;
  rols: AssignacioRolDTO[];
  ambit: Ambit | null;
  validDesde: string | null;
  validFins: string | null;
  suspes: boolean;
  suspesMotiu: string | null;
  suspesAt: string | null;
  /** Té accés ara (no suspès, dins de vigència, espai actiu) */
  actiu: boolean;
  numOverrides: number;
  createdAt: string;
  /** L'usuari actual el pot editar (guarda d'escalada) */
  potEditar: boolean;
}

export type ModeAcces = "MASTER" | "CLIO_ADMIN" | "MEMBRE" | "CAP";

/** Permisos efectius serialitzables (context de la UI, "veure com"). */
export interface PermisosEfectiusDTO {
  mode: ModeAcces;
  /** Pot entrar a l'espai */
  entrar: boolean;
  /** Nivell efectiu per funcionalitat (el més alt concedit, abans d'excepcions) */
  nivells: Record<string, NivellPermis>;
  /** Accions permeses */
  permeses: string[];
  /** Àmbit de les accions permeses que en tenen (absent = sense restricció) */
  ambits: Record<string, AmbitEfectiu>;
  /** Compatibilitat: mapa antic clau → NONE|VIEW|EDIT */
  legacy: Record<string, "NONE" | "VIEW" | "EDIT">;
}

// ─── Explicador ───────────────────────────────────────────────────────────────

export type TipusPas =
  | "MASTER"
  | "CLIO_ADMIN"
  | "ESPAI_INACTIU"
  | "NO_MEMBRE"
  | "SUSPES"
  | "FORA_DE_VIGENCIA"
  | "ROL"
  | "ROL_EXCEPCIO"
  | "OVERRIDE"
  | "AMBIT"
  | "PARE"
  | "RESULTAT";

export type EfectePas = "PERMET" | "DENEGA" | "NEUTRE" | "IGNORAT";

export interface PasExplicacio {
  tipus: TipusPas;
  efecte: EfectePas;
  /** Frase en català, llesta per mostrar */
  text: string;
  font?: { tipus: "rol" | "override" | "membre" | "usuari"; id: string; nom?: string | null };
  nivell?: NivellPermis;
  ambit?: Ambit | null;
}

export interface Explicacio {
  accio: string;
  permes: boolean;
  /** Àmbit efectiu si està permesa amb restricció */
  ambit: AmbitEfectiu | null;
  passos: PasExplicacio[];
  /** Resum d'una línia */
  resum: string;
}

// ─── Endpoints ────────────────────────────────────────────────────────────────
//  Base: /api/parlament/espais/{slug}
//  Errors: { error: string, code: "UNAUTHORIZED"|"FORBIDDEN"|"NOT_FOUND"|"VALIDATION_ERROR"|"CONFLICT"|"ESCALADA" }

export interface PermisosRolInput {
  nivells?: Record<string, NivellPermis>;
  accions?: Record<string, EfecteExcepcio>;
}

export interface AssignacioRolInput {
  rolId: string;
  ambit?: Ambit | null;
  validDesde?: string | null;
  validFins?: string | null;
}

export interface OverrideInput {
  clau: string;
  efecte: EfecteExcepcio;
  nivell?: NivellPermis | null;
  ambit?: Ambit | null;
  validDesde?: string | null;
  validFins?: string | null;
  motiu?: string | null;
}

export interface CatalegResponse {
  versio: 2;
  cataleg: AreaDef[];
  nivells: typeof NIVELL_INFO;
  plantilles: PlantillaRol[];
  colors: readonly ColorRol[];
  /** Òrgans disponibles per als àmbits (de ParlamentOrgan) */
  organs: Array<{ codi: string; nom: string; sigla: string | null; tipus: string }>;
  /** Tipologies d'iniciativa conegudes a l'espai */
  tipologies: Array<{ codi: string; nom: string | null }>;
}

export interface RolsListResponse {
  rols: RolDTO[];
  /** L'usuari actual pot crear rols */
  potCrear: boolean;
  plantilles: PlantillaRol[];
}

export interface RolCreateRequest {
  nom: string;
  descripcio?: string | null;
  color?: ColorRol | null;
  prioritat?: number;
  permisos?: PermisosRolInput;
  /** Crear a partir d'una plantilla (es pot sobreescriure qualsevol camp) */
  plantilla?: string;
  /** Clonar un rol existent (id) */
  clonarDe?: string;
}

export interface RolUpdateRequest {
  nom?: string;
  descripcio?: string | null;
  color?: ColorRol | null;
  prioritat?: number;
  permisos?: PermisosRolInput;
}

export interface RolResponse {
  rol: RolDTO;
}

export interface MembresListResponse {
  membres: MembreDTO[];
  rols: Array<Pick<RolDTO, "id" | "nom" | "color" | "prioritat" | "sistema" | "potAssignar">>;
  potAfegir: boolean;
  potEditar: boolean;
  potSuspendre: boolean;
  potExcepcions: boolean;
  /** Mostra correus */
  veuContacte: boolean;
}

export interface MembreCreateRequest {
  email: string;
  /** Rols (n'hi ha d'haver almenys un). Compatibilitat: `rolId` sol */
  rols?: AssignacioRolInput[];
  rolId?: string;
  carrec?: string;
  ambit?: Ambit | null;
  validDesde?: string | null;
  validFins?: string | null;
}

export interface MembreUpdateRequest {
  /** Substitueix totes les assignacions de rol */
  rols?: AssignacioRolInput[];
  /** Compatibilitat: canvia el rol principal (substitueix tots els rols per aquest) */
  rolId?: string;
  carrec?: string;
  ambit?: Ambit | null;
  validDesde?: string | null;
  validFins?: string | null;
  suspes?: boolean;
  suspesMotiu?: string | null;
}

export interface MembreResponse {
  membre: MembreDTO;
}

export interface OverridesListResponse {
  overrides: OverrideDTO[];
}

export interface OverrideResponse {
  override: OverrideDTO;
}

export interface EfectiusResponse {
  /** null = l'usuari actual (sense membreId) */
  membre: Pick<MembreDTO, "id" | "user" | "rols" | "suspes" | "actiu"> | null;
  efectius: PermisosEfectiusDTO;
  /** Explicació de cada acció del catàleg */
  explicacions: Record<string, Explicacio>;
}

export interface SimularResponse {
  /** "Rol Assessor/a", "Membre Anna Puig"... */
  etiqueta: string;
  efectius: PermisosEfectiusDTO;
}

export interface MatriuExport {
  generat: string;
  espai: { slug: string; nom: string };
  accions: Array<{ clau: string; label: string; funcionalitat: string; area: string }>;
  rols: Array<{ id: string; nom: string; permeses: string[] }>;
  membres: Array<{ id: string; nom: string | null; email: string | null; rols: string[]; actiu: boolean; permeses: string[]; ambits: Record<string, AmbitEfectiu> }>;
}

export const PERMISOS_ENDPOINTS = {
  /** GET → CatalegResponse */
  cataleg: "/permisos/cataleg",
  /** GET ?membreId= (absent = jo) → EfectiusResponse. Altri: cal rols.veure o membres.excepcions */
  efectius: "/permisos/efectius",
  /** GET ?membreId=&accio=&organ=&tipologia= → { explicacio: Explicacio } */
  explicar: "/permisos/explicar",
  /** GET ?rolId=a&rolId=b | ?membreId= → SimularResponse (cal rols.simular) */
  simular: "/permisos/simular",
  /** GET ?format=csv|json → MatriuExport | text/csv (cal rols.exportar) */
  matriu: "/permisos/matriu",
  /** GET → RolsListResponse; POST RolCreateRequest → RolResponse (201) */
  rols: "/rols",
  /** GET → RolResponse; PATCH RolUpdateRequest → RolResponse; DELETE ?reassignarA=rolId → { ok: true } */
  rol: (id: string) => `/rols/${id}`,
  /** GET → MembresListResponse; POST MembreCreateRequest → MembreResponse (201) */
  membres: "/membres",
  /** GET → MembreResponse; PATCH MembreUpdateRequest → MembreResponse; DELETE → { ok: true } */
  membre: (id: string) => `/membres/${id}`,
  /** GET → OverridesListResponse; POST OverrideInput → OverrideResponse (201) */
  overrides: (membreId: string) => `/membres/${membreId}/overrides`,
  /** PATCH Partial<OverrideInput> → OverrideResponse; DELETE → { ok: true } */
  override: (membreId: string, overrideId: string) => `/membres/${membreId}/overrides/${overrideId}`,
} as const;

// ─── Plantilles per a un grup parlamentari ────────────────────────────────────

const ACTIVITAT_VEURE: Record<string, NivellPermis> = {
  composicio: "VEURE", agenda: "VEURE", plens: "VEURE", comissions: "VEURE", iniciatives: "VEURE",
  tramitacio: "VEURE", govern: "VEURE", preparacio: "VEURE", cerca: "VEURE",
};
const ACTIVITAT_EDITAR: Record<string, NivellPermis> = {
  composicio: "EDITAR", agenda: "VEURE", plens: "EDITAR", comissions: "EDITAR", iniciatives: "EDITAR",
  tramitacio: "EDITAR", govern: "EDITAR", preparacio: "EDITAR", cerca: "VEURE",
};
const ACTIVITAT_GESTIONAR: Record<string, NivellPermis> = {
  ...ACTIVITAT_EDITAR, composicio: "GESTIONAR", iniciatives: "GESTIONAR", plens: "GESTIONAR", comissions: "GESTIONAR",
};

export const PLANTILLES_ROL: PlantillaRol[] = [
  {
    clau: "portaveu",
    nom: "Portaveu",
    descripcio: "Dirigeix l'activitat del grup: tot el contingut, dades sensibles i gestió de l'equip",
    color: "violet",
    prioritat: 90,
    icona: "Megaphone",
    permisos: {
      v: 2,
      nivells: {
        ...ACTIVITAT_GESTIONAR, tauler: "GESTIONAR", ia: "EDITAR", mcp: "VEURE", notes_privades: "EDITAR", contactes: "EDITAR",
        membres: "GESTIONAR", rols: "VEURE", sincronitzacio: "EDITAR", configuracio: "VEURE", auditoria: "VEURE",
      },
    },
  },
  {
    clau: "cap_gabinet",
    nom: "Cap de gabinet",
    descripcio: "Coordina l'equip tècnic: gestiona membres, rols, tauler i sincronització",
    color: "indigo",
    prioritat: 85,
    icona: "Briefcase",
    permisos: {
      v: 2,
      nivells: {
        ...ACTIVITAT_GESTIONAR, tauler: "GESTIONAR", ia: "EDITAR", mcp: "EDITAR", notes_privades: "EDITAR", contactes: "EDITAR",
        membres: "GESTIONAR", rols: "GESTIONAR", sincronitzacio: "GESTIONAR", configuracio: "EDITAR", auditoria: "VEURE",
      },
    },
  },
  {
    clau: "diputat",
    nom: "Diputat/da",
    descripcio: "Treballa tota l'activitat parlamentària i el tauler; veu l'equip però no el gestiona",
    color: "blue",
    prioritat: 70,
    icona: "UserRound",
    permisos: {
      v: 2,
      nivells: {
        ...ACTIVITAT_EDITAR, tauler: "EDITAR", ia: "EDITAR", mcp: "VEURE", notes_privades: "VEURE", contactes: "VEURE",
        membres: "VEURE", sincronitzacio: "VEURE", configuracio: "VEURE",
      },
    },
  },
  {
    clau: "assessor_comissio",
    nom: "Assessor/a de comissió",
    descripcio: "Prepara les comissions i iniciatives que porta; pensat per restringir-lo a uns òrgans",
    color: "emerald",
    prioritat: 50,
    icona: "BookOpenCheck",
    suggereixAmbit: ["organ", "tipologia"],
    permisos: {
      v: 2,
      nivells: {
        composicio: "VEURE", agenda: "VEURE", plens: "VEURE", comissions: "EDITAR", iniciatives: "EDITAR",
        tramitacio: "EDITAR", govern: "VEURE", preparacio: "EDITAR", cerca: "VEURE",
        tauler: "EDITAR", ia: "EDITAR", membres: "VEURE",
      },
    },
  },
  {
    clau: "premsa",
    nom: "Premsa",
    descripcio: "Consulta l'activitat i n'exporta els materials; treballa el tauler de comunicació",
    color: "amber",
    prioritat: 40,
    icona: "Newspaper",
    permisos: {
      v: 2,
      nivells: { ...ACTIVITAT_VEURE, tauler: "EDITAR", ia: "VEURE" },
    },
  },
  {
    clau: "becari",
    nom: "Becari/a",
    descripcio: "Lectura de l'activitat i del tauler, amb permís per comentar; sense exportacions",
    color: "cyan",
    prioritat: 20,
    icona: "GraduationCap",
    permisos: {
      v: 2,
      nivells: { ...ACTIVITAT_VEURE, tauler: "VEURE" },
      accions: { "tauler.comentar": "PERMET", "iniciatives.exportar": "DENEGA", "plens.exportar": "DENEGA", "comissions.exportar": "DENEGA" },
    },
  },
  {
    clau: "consulta",
    nom: "Consulta",
    descripcio: "Només lectura de l'activitat parlamentària i del tauler",
    color: "slate",
    prioritat: 10,
    icona: "Eye",
    permisos: { v: 2, nivells: { ...ACTIVITAT_VEURE, tauler: "VEURE" } },
  },
];

export const PLANTILLA_PER_CLAU: Record<string, PlantillaRol> = Object.fromEntries(PLANTILLES_ROL.map((p) => [p.clau, p]));
