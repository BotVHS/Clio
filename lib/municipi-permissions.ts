/**
 * Catàleg i motor de permisos dels espais municipals — part pura.
 *
 * Cada espai municipal (EspaiMunicipal) és compartimentat: té els seus propis
 * rols (MunicipiRol) i cada membre (MunicipiMembre) en té exactament un. El rol
 * guarda un mapa clau → nivell amb les funcionalitats d'aquest catàleg.
 *
 * A diferència del catàleg global de Clio (lib/permissions-catalog.ts), aquí
 * l'absència de registre és NONE: dins d'un municipi res no es permet si no
 * s'ha autoritzat expressament.
 *
 * Sense dependències de BD: s'importa des del client (matriu de permisos) i es
 * testeja a __tests__/municipi-permissions.test.ts. La part amb BD és a
 * lib/municipi-access.ts.
 */

import type { PermLevel } from "./permissions-catalog";

export type { PermLevel };

export interface MunicipiPermFeature {
  key: string;
  label: string;
  description: string;
  levels: PermLevel[];
  /** Funcionalitat de la qual depèn: si és NONE, aquesta també ho és */
  parent?: string;
}

export interface MunicipiPermGroup {
  key: string;
  label: string;
  features: MunicipiPermFeature[];
}

export const MUNICIPI_PERMISSION_CATALOG: MunicipiPermGroup[] = [
  {
    key: "decrets",
    label: "Decrets d'alcaldia",
    features: [
      {
        key: "decrets",
        label: "Decrets",
        description: "Veure els decrets del municipi (Editar: importar-ne, processar-los amb IA i generar embeddings)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
      {
        key: "decrets.analisi",
        label: "Analista del partit",
        description: "Generar l'anàlisi d'oportunitat política d'un decret",
        levels: ["NONE", "EDIT"],
        parent: "decrets",
      },
      {
        key: "decrets.eliminar",
        label: "Eliminar decrets",
        description: "Esborrar decrets importats",
        levels: ["NONE", "EDIT"],
        parent: "decrets",
      },
    ],
  },
  {
    key: "tauler",
    label: "Tauler i sprints",
    features: [
      {
        key: "tauler",
        label: "Tauler kanban",
        description: "Veure el tauler, el backlog i els sprints (Editar: crear, moure i editar targetes, subtasques i comentaris)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
      {
        key: "tauler.sprints",
        label: "Gestionar sprints i columnes",
        description: "Crear, iniciar i tancar sprints, i configurar les columnes del tauler",
        levels: ["NONE", "EDIT"],
        parent: "tauler",
      },
    ],
  },
  {
    key: "plens",
    label: "Plens",
    features: [
      {
        key: "plens",
        label: "Plens i transcripcions",
        description: "Veure els plens transcrits (Editar: afegir vídeos de YouTube, reintentar o cancel·lar-ne el processament, anomenar els parlants i obtenir l'enllaç de l'àudio)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
      {
        key: "plens.ia",
        label: "Validar anàlisis IA",
        description: "Acceptar o rebutjar les anàlisis IA en quarantena i actualitzar l'estat dels compromisos",
        levels: ["NONE", "EDIT"],
        parent: "plens",
      },
      {
        key: "plens.personalitat",
        label: "Perfil de personalitat (IA)",
        description: "Veure l'anàlisi de personalitat amb IA de les fitxes dels regidors (generar-la és només per a administradors)",
        levels: ["NONE", "VIEW"],
        parent: "plens",
      },
      {
        key: "plens.eliminar",
        label: "Eliminar plens",
        description: "Esborrar plens i les seves transcripcions",
        levels: ["NONE", "EDIT"],
        parent: "plens",
      },
    ],
  },
  {
    key: "altaveu",
    label: "Altaveu (xarxes socials)",
    features: [
      {
        key: "altaveu",
        label: "Altaveu: projectes de vídeo",
        description: "Veure i editar els projectes d'Altaveu d'aquest espai i enviar-hi talls dels plens (Veure: veure'ls i descarregar-ne les exportacions)",
        levels: ["NONE", "VIEW", "EDIT"],
        parent: "plens",
      },
      {
        key: "altaveu.eliminar",
        label: "Eliminar projectes i mitjans",
        description: "Esborrar projectes i mitjans d'Altaveu de l'espai (també d'altres membres) i els seus fitxers de vídeo",
        levels: ["NONE", "EDIT"],
        parent: "altaveu",
      },
      {
        key: "altaveu.marca",
        label: "Marca i plantilles",
        description: "Gestionar el kit de marca i les plantilles de projecte d'Altaveu de l'espai",
        levels: ["NONE", "EDIT"],
        parent: "altaveu",
      },
      {
        key: "altaveu.aprovar",
        label: "Aprovar vídeos",
        description: "Aprovar o demanar canvis als projectes d'Altaveu de l'espai en revisió, i decidir si cal aprovació abans d'exportar",
        levels: ["NONE", "EDIT"],
        parent: "altaveu",
      },
    ],
  },
  {
    key: "juntes",
    label: "Junta de Govern Local",
    features: [
      {
        key: "juntes",
        label: "Juntes de Govern",
        description: "Veure les actes de la Junta de Govern Local i els seus acords (Editar: importar actes i processar-les amb IA)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
      {
        key: "juntes.eliminar",
        label: "Eliminar juntes",
        description: "Esborrar actes de la Junta de Govern importades",
        levels: ["NONE", "EDIT"],
        parent: "juntes",
      },
    ],
  },
  {
    key: "preparacio",
    label: "Preparació del ple",
    features: [
      {
        key: "preparacio",
        label: "Preparar el ple",
        description: "Veure els projectes de preparació del ple, el seu informe i les mocions en preparació (Editar: crear-ne, adjuntar-hi documents, generar l'informe amb IA, fer servir el xat i redactar i analitzar mocions amb IA)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
    ],
  },
  {
    key: "reunions",
    label: "Reunions",
    features: [
      {
        key: "reunions",
        label: "Reunions",
        description:
          "Veure les reunions del grup (no restringides): fitxa, recursos, àudio, transcripció, anàlisi prèvia i conclusions (Editar: crear-ne, adjuntar recursos i àudio, transcriure, identificar parlants i generar els informes amb IA)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
      {
        key: "reunions.confidencial",
        label: "Contradiccions i perfils (confidencial)",
        description: "Veure les contradiccions dels interlocutors amb el que havien dit abans i el seu perfil d'estil a la reunió",
        levels: ["NONE", "VIEW"],
        parent: "reunions",
      },
      {
        key: "reunions.totes",
        label: "Supervisar reunions restringides",
        description: "Veure (i amb Editar, modificar) també les reunions restringides on no s'ha donat accés explícit",
        levels: ["NONE", "VIEW", "EDIT"],
        parent: "reunions",
      },
      {
        key: "reunions.eliminar",
        label: "Eliminar reunions",
        description: "Esborrar reunions, els seus recursos, l'àudio i la transcripció",
        levels: ["NONE", "EDIT"],
        parent: "reunions",
      },
    ],
  },
  {
    key: "coneixement",
    label: "Base de Coneixement",
    features: [
      {
        key: "coneixement",
        label: "Base de Coneixement",
        description: "Veure els textos de referència i l'arxiu de mocions del municipi (Editar: afegir-ne, editar-ne les metadades i eliminar-ne)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
    ],
  },
  {
    key: "programa",
    label: "Programa electoral",
    features: [
      {
        key: "programa",
        label: "Programa electoral",
        description:
          "Veure el programa electoral del municipi: punts, pluja d'idees, actes, mesures, argumentari i documents (Editar: crear i desenvolupar punts, aportar idees, mesures i material, i desar el text definitiu)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
      {
        key: "programa.aprovar",
        label: "Aprovar (cap de llista)",
        description: "Aprovar punts com a definitius (en bloqueja els compromisos), retornar-los amb comentaris, reobrir-los i aprovar el programa",
        levels: ["NONE", "EDIT"],
        parent: "programa",
      },
      {
        key: "programa.gestionar",
        label: "Coordinar el programa",
        description: "Crear programes, gestionar eixos i configuració, canviar l'estat del programa, i retornar o descartar punts",
        levels: ["NONE", "EDIT"],
        parent: "programa",
      },
      {
        key: "programa.ia",
        label: "Assistent IA del programa",
        description: "Suggerir mesures, processar actes, agrupar idees, detectar buits, preparar l'argumentari i redactar textos amb IA",
        levels: ["NONE", "EDIT"],
        parent: "programa",
      },
      {
        key: "programa.eliminar",
        label: "Eliminar punts i programes",
        description: "Esborrar punts del programa i programes arxivats",
        levels: ["NONE", "EDIT"],
        parent: "programa",
      },
    ],
  },
  {
    key: "atles",
    label: "Organització territorial (Atles)",
    features: [
      {
        key: "atles",
        label: "Organització (Atles)",
        description:
          "Veure l'organització del partit al municipi vinculat: implantació i historial, comitè executiu local i junta, candidatura, regidors, objectius, activitats i alertes (Editar: modificar-ho tot, només dins d'aquest municipi i, a Barcelona, dels seus districtes i barris)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
      {
        key: "atles.contactes",
        label: "Contactes de les persones",
        description: "Veure (i, amb Editar, modificar) el telèfon, l'email i les notes de les persones de l'organització del municipi. Cada consulta queda registrada",
        levels: ["NONE", "VIEW", "EDIT"],
        parent: "atles",
      },
      {
        key: "atles.vincle",
        label: "Vincular amb l'Atles",
        description: "Triar (o treure) el municipi oficial de l'Atles amb què es vincula aquest espai",
        levels: ["NONE", "EDIT"],
        parent: "atles",
      },
    ],
  },
  {
    key: "gestio",
    label: "Gestió del municipi",
    features: [
      {
        key: "membres",
        label: "Usuaris",
        description: "Veure qui té accés al municipi (Editar: donar d'alta usuaris exclusius, canviar-ne el rol i treure'ls)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
      {
        key: "permisos",
        label: "Rols i permisos",
        description: "Crear, editar i eliminar els rols del municipi i els seus permisos",
        levels: ["NONE", "EDIT"],
      },
      {
        key: "auditoria",
        label: "Auditoria",
        description: "Consultar i exportar el registre d'auditoria de l'espai (qui ha fet què, quan i des d'on)",
        levels: ["NONE", "VIEW"],
      },
    ],
  },
];

export const MUNICIPI_FEATURES: MunicipiPermFeature[] = MUNICIPI_PERMISSION_CATALOG.flatMap((g) => g.features);

export const MUNICIPI_FEATURE_MAP: Record<string, MunicipiPermFeature> = Object.fromEntries(
  MUNICIPI_FEATURES.map((f) => [f.key, f])
);

export type MunicipiPermKey = (typeof MUNICIPI_FEATURES)[number]["key"];

export type MunicipiPermisos = Record<string, PermLevel>;

const LEVEL_ORDER: Record<PermLevel, number> = { NONE: 0, VIEW: 1, EDIT: 2 };

export function municipiLevelAtLeast(level: PermLevel | undefined, min: PermLevel): boolean {
  return LEVEL_ORDER[level ?? "NONE"] >= LEVEL_ORDER[min];
}

/** Permisos complets (rol Administrador i administradors de Clio en la gestió). */
export function fullMunicipiPermisos(): MunicipiPermisos {
  return Object.fromEntries(MUNICIPI_FEATURES.map((f) => [f.key, f.levels[f.levels.length - 1]]));
}

/** Cap permís. */
export function emptyMunicipiPermisos(): MunicipiPermisos {
  return Object.fromEntries(MUNICIPI_FEATURES.map((f) => [f.key, "NONE" as PermLevel]));
}

/**
 * Normalitza un JSON guardat (o rebut de l'API) a un mapa complet i vàlid:
 * claus desconegudes fora, nivells invàlids retallats, absència = NONE i
 * cascada pare → fill.
 */
export function normalizeMunicipiPermisos(raw: unknown): MunicipiPermisos {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out = emptyMunicipiPermisos();
  for (const f of MUNICIPI_FEATURES) {
    const v = src[f.key];
    if (v !== "NONE" && v !== "VIEW" && v !== "EDIT") continue;
    if (f.levels.includes(v)) out[f.key] = v;
    else if (v === "EDIT" && f.levels.includes("VIEW")) out[f.key] = "VIEW";
    else if (v === "VIEW" && f.levels.includes("EDIT")) out[f.key] = "NONE";
  }
  for (const f of MUNICIPI_FEATURES) {
    if (f.parent && out[f.parent] === "NONE") out[f.key] = "NONE";
  }
  return out;
}

/** Valida un mapa rebut de l'API: totes les claus conegudes i nivells vàlids per a cada clau. */
export function isValidMunicipiPermisosInput(raw: unknown): raw is Record<string, PermLevel> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const f = MUNICIPI_FEATURE_MAP[k];
    if (!f) return false;
    if (typeof v !== "string" || !f.levels.includes(v as PermLevel)) return false;
  }
  return true;
}

/** Cert si `a` no dona cap permís per sobre de `b` (per evitar escalades en assignar rols). */
export function municipiPermisosWithin(a: MunicipiPermisos, b: MunicipiPermisos): boolean {
  return MUNICIPI_FEATURES.every((f) => LEVEL_ORDER[a[f.key] ?? "NONE"] <= LEVEL_ORDER[b[f.key] ?? "NONE"]);
}

/** Rols que es creen amb cada espai nou. */
export const DEFAULT_MUNICIPI_ROLS: Array<{ nom: string; descripcio: string; sistema: boolean; permisos: MunicipiPermisos }> = [
  {
    nom: "Administrador",
    descripcio: "Accés complet al municipi, inclosa la gestió d'usuaris i permisos",
    sistema: true,
    permisos: fullMunicipiPermisos(),
  },
  {
    nom: "Assessor",
    descripcio: "Treballa els decrets (importar, processar i analitzar) sense gestionar l'espai",
    sistema: false,
    permisos: {
      decrets: "EDIT",
      "decrets.analisi": "EDIT",
      "decrets.eliminar": "NONE",
      juntes: "EDIT",
      "juntes.eliminar": "NONE",
      preparacio: "EDIT",
      reunions: "EDIT",
      "reunions.confidencial": "VIEW",
      "reunions.totes": "NONE",
      "reunions.eliminar": "NONE",
      coneixement: "EDIT",
      programa: "EDIT",
      "programa.aprovar": "NONE",
      "programa.gestionar": "NONE",
      "programa.ia": "EDIT",
      "programa.eliminar": "NONE",
      tauler: "EDIT",
      "tauler.sprints": "NONE",
      plens: "EDIT",
      "plens.ia": "NONE",
      "plens.personalitat": "NONE",
      "plens.eliminar": "NONE",
      altaveu: "EDIT",
      "altaveu.eliminar": "NONE",
      "altaveu.marca": "NONE",
      "altaveu.aprovar": "NONE",
      atles: "VIEW",
      "atles.contactes": "NONE",
      "atles.vincle": "NONE",
      membres: "VIEW",
      permisos: "NONE",
      auditoria: "NONE",
    },
  },
  {
    nom: "Consulta",
    descripcio: "Només lectura dels decrets",
    sistema: false,
    permisos: {
      decrets: "VIEW",
      "decrets.analisi": "NONE",
      "decrets.eliminar": "NONE",
      juntes: "VIEW",
      "juntes.eliminar": "NONE",
      preparacio: "VIEW",
      // Reunions: contingut sensible, cap accés per defecte
      reunions: "NONE",
      "reunions.confidencial": "NONE",
      "reunions.totes": "NONE",
      "reunions.eliminar": "NONE",
      coneixement: "VIEW",
      programa: "VIEW",
      "programa.aprovar": "NONE",
      "programa.gestionar": "NONE",
      "programa.ia": "NONE",
      "programa.eliminar": "NONE",
      tauler: "VIEW",
      "tauler.sprints": "NONE",
      plens: "VIEW",
      "plens.ia": "NONE",
      "plens.personalitat": "NONE",
      "plens.eliminar": "NONE",
      altaveu: "VIEW",
      "altaveu.eliminar": "NONE",
      "altaveu.marca": "NONE",
      "altaveu.aprovar": "NONE",
      atles: "NONE",
      "atles.contactes": "NONE",
      "atles.vincle": "NONE",
      membres: "NONE",
      permisos: "NONE",
      auditoria: "NONE",
    },
  },
];

// ─── Slugs i hosts ────────────────────────────────────────────────────────────

/** Segments que no poden ser slug perquè col·lideixen amb rutes o subdominis habituals. */
const RESERVED_SLUGS = new Set([
  "www", "api", "admin", "app", "login", "acces", "mail", "static", "assets", "clio",
  // col·lisions amb rutes estàtiques de /municipi i /api/municipi
  "espais", "decrets",
]);

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;

export function isValidMunicipiSlug(slug: unknown): slug is string {
  return typeof slug === "string" && SLUG_RE.test(slug) && !RESERVED_SLUGS.has(slug);
}

/** "L'Hospitalet de Llobregat" → "lhospitalet-de-llobregat" */
export function slugifyMunicipi(nom: string): string {
  return nom
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/·/g, "")
    .replace(/['’`´]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
}

/**
 * Extreu el slug d'un municipi del host de la petició ({slug}.localhost:3000,
 * {slug}.clio.exemple.cat...). `baseHosts` són els dominis base configurats
 * (MUNICIPI_BASE_HOSTS, per defecte "localhost"). Retorna null si el host no és
 * un subdomini de municipi.
 */
export function municipiSlugFromHost(host: string | null | undefined, baseHosts: readonly string[]): string | null {
  if (!host) return null;
  const hostname = host.split(":")[0].trim().toLowerCase().replace(/\.$/, "");
  for (const base of baseHosts) {
    const b = base.trim().toLowerCase();
    if (!b || !hostname.endsWith(`.${b}`)) continue;
    const sub = hostname.slice(0, -(b.length + 1));
    if (sub.includes(".")) return null;
    return isValidMunicipiSlug(sub) ? sub : null;
  }
  return null;
}

/** Llegeix MUNICIPI_BASE_HOSTS ("localhost,clio.exemple.cat"). */
export function parseMunicipiBaseHosts(env: string | undefined): string[] {
  const list = (env ?? "localhost").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  return list.length ? list : ["localhost"];
}
