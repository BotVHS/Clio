/**
 * Catàleg complet de funcionalitats de Clio controlables pel sistema de permisos granulars.
 *
 * Cada funcionalitat té una clau única i un conjunt de nivells possibles:
 *   - NONE: l'usuari no veu ni pot usar la funcionalitat
 *   - VIEW: només visualització
 *   - EDIT: visualització i edició/creació
 *
 * Les funcionalitats de tipus "section" controlen l'accés a tota la secció
 * (navegació + pàgina). Si una secció és NONE, totes les funcionalitats del
 * seu grup queden a NONE automàticament.
 *
 * Absència de registre a la BD = nivell per defecte (el màxim de la funcionalitat),
 * de manera que el comportament actual es preserva fins que l'admin restringeixi.
 */

export type PermLevel = "NONE" | "VIEW" | "EDIT";

export type FeatureKind = "section" | "feature" | "action";

export interface PermissionFeature {
  key: string;
  label: string;
  description: string;
  /** Nivells seleccionables per aquesta funcionalitat, en ordre creixent */
  levels: PermLevel[];
  kind: FeatureKind;
  /**
   * Nivell per defecte quan no hi ha registre a la BD.
   * Si s'omet, el defecte és el nivell màxim (accés complet, comportament històric).
   * Les funcionalitats d'administració usen NONE: només s'hi accedeix si es delega.
   */
  defaultLevel?: PermLevel;
}

export interface PermissionGroup {
  key: string;
  label: string;
  /** Clau de la funcionalitat "section" que governa el grup */
  sectionKey: string;
  features: PermissionFeature[];
}

export const PERMISSION_CATALOG: PermissionGroup[] = [
  {
    key: "inici",
    label: "Inici",
    sectionKey: "dashboard",
    features: [
      {
        key: "dashboard",
        label: "Pàgina d'inici",
        description: "Dashboard amb estadístiques i activitat recent",
        levels: ["NONE", "VIEW"],
        kind: "section",
      },
    ],
  },
  {
    key: "intervencions",
    label: "Intervencions",
    sectionKey: "intervencions",
    features: [
      {
        key: "intervencions",
        label: "Secció Intervencions",
        description: "Llistat i fitxes d'intervencions parlamentàries",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "section",
      },
      {
        key: "intervencions.crear",
        label: "Crear intervencions",
        description: "Crear noves intervencions (pàgina Nova intervenció)",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
      {
        key: "intervencions.eliminar",
        label: "Eliminar intervencions",
        description: "Esborrar intervencions existents",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
      {
        key: "transcripcions",
        label: "Transcripcions",
        description: "Veure transcripcions completes de sessions",
        levels: ["NONE", "VIEW"],
        kind: "feature",
      },
    ],
  },
  {
    key: "agenda",
    label: "Agenda",
    sectionKey: "agenda",
    features: [
      {
        key: "agenda",
        label: "Secció Agenda",
        description: "Agenda personal (targetes assignades als taulers) i terminis parlamentaris (EDIT: crear terminis)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "section",
      },
    ],
  },
  {
    key: "cerca",
    label: "Cerca",
    sectionKey: "cerca",
    features: [
      {
        key: "cerca",
        label: "Cerca full-text",
        description: "Cerca de text complet d'intervencions parlamentàries",
        levels: ["NONE", "VIEW"],
        kind: "section",
      },
    ],
  },
  {
    key: "cerca-ia",
    label: "Cerca IA",
    sectionKey: "cerca-ia",
    features: [
      {
        key: "cerca-ia",
        label: "Cerca semàntica IA",
        description: "Cerca semàntica amb intel·ligència artificial",
        levels: ["NONE", "VIEW"],
        kind: "section",
      },
      {
        key: "cerca-ia.historial",
        label: "Historial de consultes",
        description: "Veure l'historial de consultes de Cerca IA",
        levels: ["NONE", "VIEW"],
        kind: "feature",
      },
    ],
  },
  {
    key: "drive",
    label: "Arxius",
    sectionKey: "drive",
    features: [
      {
        key: "drive",
        label: "Secció Arxius",
        description: "Gestió documental: carpetes i fitxers (EDIT permet pujar, moure i editar)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "section",
      },
      {
        key: "drive.compartir",
        label: "Compartir fitxers",
        description: "Crear enllaços de compartició i gestionar accessos",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
      {
        key: "drive.eliminar",
        label: "Eliminar fitxers",
        description: "Enviar fitxers a la paperera i restaurar-los",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
      {
        key: "drive.exportar",
        label: "Descarregar i exportar",
        description: "Descarregar fitxers, ZIP i exportacions CSV",
        levels: ["NONE", "VIEW"],
        kind: "feature",
      },
      {
        key: "drive.ia",
        label: "IA de documents",
        description: "Anàlisi amb IA i xat sobre el contingut dels documents",
        levels: ["NONE", "VIEW"],
        kind: "feature",
      },
    ],
  },
  {
    key: "xarxes-socials",
    label: "Xarxes Socials",
    sectionKey: "xarxes-socials",
    features: [
      {
        key: "xarxes-socials",
        label: "Secció Xarxes Socials",
        description: "Monitoratge de comptes i publicacions (la gestió és només per a admins)",
        levels: ["NONE", "VIEW"],
        kind: "section",
      },
    ],
  },
  {
    key: "altaveu",
    label: "Altaveu",
    sectionKey: "altaveu",
    features: [
      {
        key: "altaveu",
        label: "Secció Altaveu",
        description:
          "Editor de vídeo per a xarxes socials. Veure: projectes compartits i descàrrega d'exportacions. Editar: crear projectes, importar mitjans i exportar (consumeix CPU i disc del servidor)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "section",
        defaultLevel: "NONE",
      },
      {
        key: "altaveu.eliminar",
        label: "Eliminar projectes i mitjans d'altres",
        description: "Eliminar projectes i recursos d'Altaveu dels quals no és propietari",
        levels: ["NONE", "EDIT"],
        kind: "action",
        defaultLevel: "NONE",
      },
      {
        key: "altaveu.youtube",
        label: "Importar vídeos de YouTube",
        description: "Importar vídeos arbitraris de YouTube (no plens): implica riscos de drets i de bloqueig de yt-dlp",
        levels: ["NONE", "EDIT"],
        kind: "action",
        defaultLevel: "NONE",
      },
      {
        key: "altaveu.organitzacio",
        label: "Projectes de l'organització",
        description: "Veure: projectes i mitjans amb visibilitat «Organització». Editar: publicar-n'hi",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "VIEW",
      },
      {
        key: "altaveu.marca",
        label: "Marques i plantilles globals",
        description: "Gestionar els kits de marca i les plantilles de projecte visibles a tota l'organització",
        levels: ["NONE", "EDIT"],
        kind: "action",
        defaultLevel: "NONE",
      },
      {
        key: "altaveu.aprovar",
        label: "Aprovar vídeos",
        description: "Aprovar o demanar canvis als projectes d'Altaveu en revisió (flux d'aprovació) dels projectes sense àmbit municipal",
        levels: ["NONE", "EDIT"],
        kind: "action",
        defaultLevel: "NONE",
      },
    ],
  },
  {
    key: "premsa",
    label: "Premsa",
    sectionKey: "premsa",
    features: [
      {
        key: "premsa",
        label: "Secció Premsa",
        description: "Monitor de notícies de Catalunya",
        levels: ["NONE", "VIEW"],
        kind: "section",
      },
      {
        key: "premsa.termes",
        label: "Termes de monitoratge",
        description: "Crear i gestionar termes propis de monitoratge i alertes",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
      {
        key: "premsa.alertes",
        label: "Alertes de premsa",
        description: "Veure i marcar com a llegides les alertes de notícies",
        levels: ["NONE", "VIEW"],
        kind: "feature",
      },
    ],
  },
  {
    key: "propostes-resolucio",
    label: "Propostes de Resolució",
    sectionKey: "propostes-resolucio",
    features: [
      {
        key: "propostes-resolucio",
        label: "Secció Propostes de Resolució",
        description: "Consulta i edició de propostes de resolució",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "section",
      },
      {
        key: "propostes-resolucio.eliminar",
        label: "Eliminar propostes",
        description: "Esborrar propostes de resolució",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
    ],
  },
  {
    key: "jovent",
    label: "Jovent",
    sectionKey: "jovent",
    features: [
      {
        key: "jovent",
        label: "Secció Jovent",
        description: "Gestió de militants i territoris (EDIT permet modificar militants)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "section",
      },
      {
        key: "jovent.import",
        label: "Importar militants",
        description: "Importació massiva de militants des de fitxers",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
      {
        key: "jovent.informes",
        label: "Informes",
        description: "Veure i generar informes del Jovent",
        levels: ["NONE", "VIEW"],
        kind: "feature",
      },
      {
        key: "jovent.objectius",
        label: "Objectius",
        description: "Veure i editar objectius territorials",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
      },
      {
        key: "jovent.tauler",
        label: "Tauler i sprints",
        description: "Tauler kanban del Jovent (VIEW per consultar-lo, EDIT per crear, moure i comentar targetes)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
      },
      {
        key: "jovent.tauler.sprints",
        label: "Gestionar sprints i columnes",
        description: "Planificar, iniciar i tancar sprints, configurar columnes i moderar comentaris del tauler",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
    ],
  },
  {
    key: "organigrama",
    label: "Organigrama",
    sectionKey: "organigrama",
    features: [
      {
        key: "organigrama",
        label: "Secció Organigrama",
        description:
          "Esquemes visuals de l'organització del partit: secretaries, comitès executius i responsables (EDIT permet crear i editar organigrames)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "section",
      },
      {
        key: "organigrama.compartir",
        label: "Compartir organigrames",
        description: "Crear i revocar enllaços públics de només lectura (amb caducitat)",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
      {
        key: "organigrama.eliminar",
        label: "Eliminar organigrames",
        description: "Esborrar definitivament organigrames i el seu historial de versions",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
    ],
  },
  {
    key: "investigacio",
    label: "Investigació",
    sectionKey: "investigacio",
    features: [
      {
        key: "investigacio",
        label: "Mòdul Investigació",
        description:
          "Mapes de vinculacions societàries (empreses, càrrecs i persones) a partir de datoscif.es, amb detecció de duplicats i anàlisi de vincles. Conté dades personals: EDIT permet crear investigacions, llançar rastrejos, fusionar identitats i marcar entitats",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "section",
        defaultLevel: "NONE",
      },
      {
        key: "investigacio.llistes",
        label: "Llistes de referència",
        description: "Importar i eliminar llistes de càrrecs públics i adjudicataris per encreuar-les amb les investigacions",
        levels: ["NONE", "EDIT"],
        kind: "action",
        defaultLevel: "NONE",
      },
      {
        key: "investigacio.eliminar",
        label: "Eliminar investigacions",
        description: "Esborrar definitivament investigacions (les dades descarregades de datoscif es conserven)",
        levels: ["NONE", "EDIT"],
        kind: "action",
        defaultLevel: "NONE",
      },
    ],
  },
  {
    key: "atles",
    label: "Atles territorial",
    sectionKey: "atles",
    features: [
      {
        key: "atles",
        label: "Mòdul Atles territorial",
        description:
          "Mapa d'implantació per municipi, comarca i vegueria, fitxes i alertes (EDIT permet canviar l'estat d'implantació, objectius i notes)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "section",
        defaultLevel: "NONE",
      },
      {
        key: "atles.organs",
        label: "Òrgans i càrrecs",
        description:
          "Comitès executius, juntes i càrrecs (assignar, cessar, vacants, reunions)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
      {
        key: "atles.candidatures",
        label: "Candidatures",
        description:
          "Caps de llista i llistes municipals (ordre, titulars i suplents, paritat, aprovacions)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
      {
        key: "atles.persones",
        label: "Dades de contacte",
        description:
          "Veure telèfons i correus de les persones de l'organització (dades d'afiliació: art. 9 RGPD; queda auditat)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
      {
        key: "atles.importar",
        label: "Importacions",
        description:
          "Importar estats, càrrecs, candidatures, població i resultats electorals des de CSV/XLSX",
        levels: ["NONE", "EDIT"],
        kind: "action",
        defaultLevel: "NONE",
      },
      {
        key: "atles.exportar",
        label: "Exportacions",
        description:
          "Exportar taules (CSV/XLSX) i informes de comarca (PDF); les exportacions queden auditades",
        levels: ["NONE", "EDIT"],
        kind: "action",
        defaultLevel: "NONE",
      },
      {
        key: "atles.configuracio",
        label: "Configuració de l'Atles",
        description:
          "Catàlegs d'òrgans, càrrecs, estats d'implantació i regles d'alerta",
        levels: ["NONE", "EDIT"],
        kind: "action",
        defaultLevel: "NONE",
      },
    ],
  },
  {
    key: "diad",
    label: "Dia D (interventors i apoderats)",
    sectionKey: "diad",
    features: [
      {
        key: "diad",
        label: "Mòdul Dia D",
        description:
          "Preparació i seguiment del dia de les eleccions: meses, cobertura, incidències i actes (EDIT permet gestionar col·legis, meses i assignacions)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "section",
        defaultLevel: "NONE",
      },
      {
        key: "diad.configuracio",
        label: "Configuració d'eleccions",
        description:
          "Crear eleccions, candidatures, escalat i ús d'IA externa",
        levels: ["NONE", "EDIT"],
        kind: "action",
        defaultLevel: "NONE",
      },
      {
        key: "diad.persones",
        label: "Interventors i apoderats",
        description:
          "Fitxes de persones, assignacions i acreditacions",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
      {
        key: "diad.persones.dni",
        label: "DNI i telèfon",
        description:
          "Veure el DNI i el telèfon desxifrats i exportar credencials per a la Junta Electoral (queda auditat)",
        levels: ["NONE", "VIEW"],
        kind: "action",
        defaultLevel: "NONE",
      },
      {
        key: "diad.import",
        label: "Importacions",
        description:
          "Importar meses, col·legis, persones i resultats",
        levels: ["NONE", "EDIT"],
        kind: "action",
        defaultLevel: "NONE",
      },
      {
        key: "diad.coordinacio",
        label: "Coordinadors",
        description:
          "Definir coordinadors i els seus àmbits (nacional, vegueria, comarca, municipi, col·legi)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
      {
        key: "diad.accessos",
        label: "Accessos de camp",
        description:
          "Generar i revocar enllaços i PIN dels interventors",
        levels: ["NONE", "EDIT"],
        kind: "action",
        defaultLevel: "NONE",
      },
      {
        key: "diad.warroom",
        label: "War room",
        description:
          "Tauler en viu de tota l'elecció; EDIT permet enviar avisos, reconèixer alertes i fer triatge nacional",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
      {
        key: "diad.incidencies",
        label: "Incidències i sol·licituds",
        description:
          "Veure i gestionar incidències i sol·licituds",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
      {
        key: "diad.actes",
        label: "Actes i recomptes",
        description:
          "Revisar i validar actes d'escrutini i recomptes",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
      {
        key: "diad.exportar",
        label: "Exportacions",
        description:
          "Exportar cobertura, incidències, resultats, credencials i dossiers de reclamació",
        levels: ["NONE", "VIEW"],
        kind: "action",
        defaultLevel: "NONE",
      },
    ],
  },
  {
    key: "institucions",
    label: "Institucions",
    sectionKey: "institucions",
    features: [
      {
        key: "institucions",
        label: "Secció Institucions",
        description: "Consulta d'informació pública de diputacions i altres ens (EDIT permet editar fitxes manuals)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "section",
      },
      {
        key: "institucions.diputacions.composicio",
        label: "Editar composició de diputacions",
        description: "Crear/editar/eliminar fitxes de diputats i càrrecs (entrada manual, sense font automàtica fiable)",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
      {
        key: "institucions.diputacions.agenda",
        label: "Editar agendes manuals",
        description: "Crear/editar/eliminar entrades d'agenda manual (Girona, Lleida, Tarragona — Barcelona es sincronitza sola)",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
      {
        key: "institucions.diputacions.sync",
        label: "Sincronitzar dades públiques",
        description: "Llançar manualment la sincronització de pressupostos, licitacions, retribucions i actes",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
      {
        key: "institucions.configuracio",
        label: "Configuració d'Institucions",
        description: "Pàgina de configuració: activar institucions, llançar sincronitzacions, anàlisi massiva amb IA, embeddings i reindexació, i límits diaris",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
      {
        key: "institucions.alertes",
        label: "Revisar alertes d'institucions",
        description: "Marcar alertes com a destacades, revisades o descartades i demanar-ne la redacció amb IA",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
      {
        key: "institucions.diputacions.analisi",
        label: "Llançar detector de patrons (IA)",
        description: "Generar l'anàlisi de patrons (concentració de proveïdors, pujades de pressupost...) amb IA",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
    ],
  },
  {
    key: "parlament",
    label: "Parlament (espais del grup)",
    sectionKey: "parlament",
    features: [
      {
        key: "parlament",
        label: "Mòdul Parlament",
        description:
          "Veure el mòdul Parlament al menú (l'accés a cada espai el dona ser-ne membre). EDIT permet crear espais parlamentaris nous",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "section",
        defaultLevel: "NONE",
      },
    ],
  },
  {
    key: "secretaries",
    label: "Secretaries",
    sectionKey: "secretaries",
    features: [
      {
        key: "secretaries",
        label: "Secció Secretaries",
        description: "Gestió de secretaries del partit",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "section",
      },
    ],
  },
  {
    key: "coneixement",
    label: "Base de Coneixement",
    sectionKey: "coneixement",
    features: [
      {
        key: "coneixement",
        label: "Secció Base de Coneixement",
        description:
          "Pujar i consultar documents de referència (programa electoral, programa marc, notes de premsa) en PDF, imatge o text. EDIT permet pujar-ne de nous; el text extret (amb OCR si cal) i el seu embedding s'utilitzen com a context addicional a Cerca IA i a l'MCP",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "section",
      },
      {
        key: "coneixement.eliminar",
        label: "Eliminar documents",
        description: "Esborrar documents de la Base de Coneixement",
        levels: ["NONE", "EDIT"],
        kind: "action",
      },
    ],
  },
  {
    key: "mcp",
    label: "MCP (accés extern per IA)",
    sectionKey: "mcp",
    features: [
      {
        key: "mcp",
        label: "Claus API MCP",
        description:
          "Generar i gestionar claus personals per connectar clients externs (p.ex. Claude Desktop/Code) al corpus d'intervencions i propostes de resolució en només lectura",
        levels: ["NONE", "VIEW"],
        kind: "section",
      },
    ],
  },
  {
    key: "administracio",
    label: "Administració (delegable)",
    sectionKey: "admin",
    features: [
      {
        key: "admin",
        label: "Accés al panell d'Administració",
        description:
          "Permet entrar a la secció Admin. Per defecte només els admins hi accedeixen; activa-ho per delegar pestanyes concretes",
        levels: ["NONE", "VIEW"],
        kind: "section",
        defaultLevel: "NONE",
      },
      {
        key: "admin.usuaris",
        label: "Gestió d'usuaris",
        description:
          "Veure, crear, editar i bloquejar usuaris (els canvis de rol i contrasenyes continuen sent només per a admins)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
      {
        key: "admin.grups",
        label: "Gestió de grups",
        description: "Crear i administrar grups d'usuaris i els seus membres",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
      {
        key: "admin.alertes",
        label: "Gestió d'alertes",
        description: "Crear i enviar alertes internes als usuaris",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
      {
        key: "admin.sistema",
        label: "Operacions de sistema",
        description:
          "Sincronització del Parlament, re-extracció, reindexació Meilisearch, embeddings i importacions",
        levels: ["NONE", "EDIT"],
        kind: "action",
        defaultLevel: "NONE",
      },
      {
        key: "admin.premsa",
        label: "Administració de premsa",
        description: "Configurar periòdics, fonts RSS i paràmetres del monitor de premsa",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
      {
        key: "admin.comarques",
        label: "Comarques i municipis",
        description: "Gestionar el catàleg de comarques, municipis i sinònims",
        levels: ["NONE", "EDIT"],
        kind: "action",
        defaultLevel: "NONE",
      },
      {
        key: "admin.mcp",
        label: "Supervisió de claus MCP",
        description: "Veure (VIEW) i revocar (EDIT) les claus API MCP de qualsevol usuari (control de seguretat)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
      {
        key: "admin.xarxes-socials",
        label: "Integracions de Xarxes Socials",
        description:
          "Gestionar les credencials i connexions de X/Twitter, WhatsApp i Telegram (VIEW) i editar-les (EDIT)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
      {
        key: "admin.rgpd",
        label: "Sol·licituds RGPD",
        description:
          "Registrar i atendre sol·licituds d'accés, supressió i rectificació d'interessats (EDIT exporta les seves dades)",
        levels: ["NONE", "VIEW", "EDIT"],
        kind: "feature",
        defaultLevel: "NONE",
      },
    ],
  },
];

/** Totes les funcionalitats del catàleg, aplanades */
export const ALL_FEATURES: PermissionFeature[] = PERMISSION_CATALOG.flatMap((g) => g.features);

/** Mapa clau → funcionalitat */
export const FEATURE_MAP: Record<string, PermissionFeature> = Object.fromEntries(
  ALL_FEATURES.map((f) => [f.key, f])
);

/** Claus de totes les funcionalitats */
export const PERMISSION_KEYS = ALL_FEATURES.map((f) => f.key);

/** Claus de secció (controlen navegació i accés a pàgines) */
export const SECTION_KEYS = PERMISSION_CATALOG.map((g) => g.sectionKey);

const LEVEL_ORDER: Record<PermLevel, number> = { NONE: 0, VIEW: 1, EDIT: 2 };

export function levelAtLeast(level: PermLevel, min: PermLevel): boolean {
  return LEVEL_ORDER[level] >= LEVEL_ORDER[min];
}

/** Nivell màxim d'una funcionalitat */
export function maxLevel(feature: PermissionFeature): PermLevel {
  return feature.levels[feature.levels.length - 1];
}

/** Nivell per defecte quan no hi ha registre guardat */
export function defaultLevelOf(feature: PermissionFeature): PermLevel {
  return feature.defaultLevel ?? maxLevel(feature);
}

export function isValidPermissionKey(key: string): boolean {
  return key in FEATURE_MAP;
}

export function isValidLevelForKey(key: string, level: PermLevel): boolean {
  const feature = FEATURE_MAP[key];
  return !!feature && feature.levels.includes(level);
}

/** Grup al qual pertany una funcionalitat */
export function groupOfFeature(key: string): PermissionGroup | undefined {
  return PERMISSION_CATALOG.find((g) => g.features.some((f) => f.key === key));
}
