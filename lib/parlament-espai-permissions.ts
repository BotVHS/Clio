/**
 * LEGACY (v1). El sistema vigent és lib/parlament-permisos-contracte.ts +
 * lib/parlament-permisos-motor.ts; aquest catàleg es conserva per llegir els
 * rols antics (es normalitzen a v2 en llegir) i per a slugs i càrrecs.
 *
 * Catàleg i motor de permisos dels espais parlamentaris — part pura.
 *
 * Cada espai parlamentari (EspaiParlamentari) és compartimentat: té els seus
 * propis rols (ParlamentRol) i cada membre (ParlamentMembre) en té exactament
 * un. El rol guarda un mapa clau → nivell amb les funcionalitats d'aquest catàleg.
 *
 * Independent del mòdul Municipi (lib/municipi-permissions.ts): no en comparteix
 * ni el catàleg ni les claus. Com allà, l'absència de registre és NONE: dins d'un
 * espai res no es permet si no s'ha autoritzat expressament.
 *
 * Les funcionalitats marcades `properament` encara no estan construïdes (plens,
 * comissions...), però ja es poden configurar als rols perquè quan
 * arribin els permisos ja estiguin decidits.
 *
 * Sense dependències de BD: s'importa des del client (matriu de permisos) i es
 * testeja a __tests__/parlament-espai-permissions.test.ts. La part amb BD és a
 * lib/parlament-espai-access.ts.
 */

import type { PermLevel } from "./permissions-catalog";

export type { PermLevel };

export interface ParlamentPermFeature {
  key: string;
  label: string;
  description: string;
  levels: PermLevel[];
  /** Funcionalitat de la qual depèn: si és NONE, aquesta també ho és */
  parent?: string;
  /** Encara no construïda: es pot configurar però no té efecte visible */
  properament?: boolean;
}

export interface ParlamentPermGroup {
  key: string;
  label: string;
  features: ParlamentPermFeature[];
}

export const PARLAMENT_PERMISSION_CATALOG: ParlamentPermGroup[] = [
  {
    key: "activitat",
    label: "Activitat parlamentària",
    features: [
      {
        key: "composicio",
        label: "Composició del Parlament",
        description: "Grups parlamentaris i diputats de la legislatura (Editar: importar-la des de JSON/CSV i marcar grups propis o de govern)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
      {
        key: "agenda",
        label: "Agenda parlamentària",
        description: "Calendari de les sessions convocades del Ple, les comissions i la resta d'òrgans, amb l'ordre del dia",
        levels: ["NONE", "VIEW"],
      },
      {
        key: "plens",
        label: "Sessions plenàries",
        description: "Sessions del Ple: ordre del dia, acords i resultats, DSPC i transcripcions, i vídeo amb les intervencions (Editar: preparar-les i anotar-les)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
      {
        key: "comissions",
        label: "Comissions",
        description: "Comissions i altres òrgans: composició (amb els nostres membres), sessions, acords i vídeos",
        levels: ["NONE", "VIEW", "EDIT"],
      },
      {
        key: "iniciatives",
        label: "Iniciatives",
        description: "Radar de totes les iniciatives de la legislatura amb la seva tramitació (Editar: seguir-les, afegir-hi notes i actualitzar-les des de parlament.cat)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
      {
        key: "tramitacio",
        label: "Tramitació",
        description: "Seguiment de terminis i estats de tramitació (esmenes, ponències, votacions)",
        levels: ["NONE", "VIEW", "EDIT"],
        properament: true,
      },
      {
        key: "govern",
        label: "Control al Govern",
        description: "Seguiment de l'acció del Govern, respostes a preguntes i compromisos",
        levels: ["NONE", "VIEW", "EDIT"],
        properament: true,
      },
      {
        key: "preparacio",
        label: "Preparació",
        description: "Preparar plens i comissions amb informes i xat d'IA",
        levels: ["NONE", "VIEW", "EDIT"],
        properament: true,
      },
      {
        key: "cerca",
        label: "Cerca",
        description: "Cercador transversal de tot el contingut de l'espai",
        levels: ["NONE", "VIEW"],
        properament: true,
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
    key: "gestio",
    label: "Gestió de l'espai",
    features: [
      {
        key: "membres",
        label: "Membres",
        description: "Veure qui té accés a l'espai (Editar: afegir usuaris de Clio, canviar-ne el rol i el càrrec, i treure'ls)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
      {
        key: "rols",
        label: "Rols i permisos",
        description: "Crear, editar i eliminar els rols de l'espai i els seus permisos",
        levels: ["NONE", "EDIT"],
      },
      {
        key: "sincronitzacio",
        label: "Sincronització",
        description: "Estat i historial de les fonts de dades de parlament.cat (Editar: llançar-les a mà i configurar la sincronització automàtica i els terminis)",
        levels: ["NONE", "VIEW", "EDIT"],
      },
      {
        key: "configuracio",
        label: "Configuració",
        description: "Veure les dades de l'espai (Editar: canviar-ne el nom, la legislatura, el grup i el model d'IA)",
        levels: ["NONE", "VIEW", "EDIT"],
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

export const PARLAMENT_FEATURES: ParlamentPermFeature[] = PARLAMENT_PERMISSION_CATALOG.flatMap((g) => g.features);

export const PARLAMENT_FEATURE_MAP: Record<string, ParlamentPermFeature> = Object.fromEntries(
  PARLAMENT_FEATURES.map((f) => [f.key, f])
);

export type ParlamentPermisos = Record<string, PermLevel>;

const LEVEL_ORDER: Record<PermLevel, number> = { NONE: 0, VIEW: 1, EDIT: 2 };

export function parlamentLevelAtLeast(level: PermLevel | undefined, min: PermLevel): boolean {
  return LEVEL_ORDER[level ?? "NONE"] >= LEVEL_ORDER[min];
}

/** Permisos complets (rol Administrador). */
export function fullParlamentPermisos(): ParlamentPermisos {
  return Object.fromEntries(PARLAMENT_FEATURES.map((f) => [f.key, f.levels[f.levels.length - 1]]));
}

/** Cap permís. */
export function emptyParlamentPermisos(): ParlamentPermisos {
  return Object.fromEntries(PARLAMENT_FEATURES.map((f) => [f.key, "NONE" as PermLevel]));
}

/**
 * Normalitza un JSON guardat (o rebut de l'API) a un mapa complet i vàlid:
 * claus desconegudes fora, nivells invàlids retallats, absència = NONE i
 * cascada pare → fill.
 */
export function normalizeParlamentPermisos(raw: unknown): ParlamentPermisos {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out = emptyParlamentPermisos();
  for (const f of PARLAMENT_FEATURES) {
    const v = src[f.key];
    if (v !== "NONE" && v !== "VIEW" && v !== "EDIT") continue;
    if (f.levels.includes(v)) out[f.key] = v;
    else if (v === "EDIT" && f.levels.includes("VIEW")) out[f.key] = "VIEW";
    else if (v === "VIEW" && f.levels.includes("EDIT")) out[f.key] = "NONE";
  }
  for (const f of PARLAMENT_FEATURES) {
    if (f.parent && out[f.parent] === "NONE") out[f.key] = "NONE";
  }
  return out;
}

/** Valida un mapa rebut de l'API: totes les claus conegudes i nivells vàlids per a cada clau. */
export function isValidParlamentPermisosInput(raw: unknown): raw is Record<string, PermLevel> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const f = PARLAMENT_FEATURE_MAP[k];
    if (!f) return false;
    if (typeof v !== "string" || !f.levels.includes(v as PermLevel)) return false;
  }
  return true;
}

/** Cert si `a` no dona cap permís per sobre de `b` (per evitar escalades en assignar rols). */
export function parlamentPermisosWithin(a: ParlamentPermisos, b: ParlamentPermisos): boolean {
  return PARLAMENT_FEATURES.every((f) => LEVEL_ORDER[a[f.key] ?? "NONE"] <= LEVEL_ORDER[b[f.key] ?? "NONE"]);
}

/** Permisos efectius d'un rol guardat (el de sistema, sempre complets). */
export function rolPermisosParlament(rol: { sistema: boolean; permisos: unknown }): ParlamentPermisos {
  return rol.sistema ? fullParlamentPermisos() : normalizeParlamentPermisos(rol.permisos);
}

/** Rols que es creen amb cada espai nou. */
export const DEFAULT_PARLAMENT_ROLS: Array<{ nom: string; descripcio: string; sistema: boolean; permisos: ParlamentPermisos }> = [
  {
    nom: "Administrador",
    descripcio: "Accés complet a l'espai, inclosa la gestió de membres, rols i configuració",
    sistema: true,
    permisos: fullParlamentPermisos(),
  },
  {
    nom: "Diputat/da",
    descripcio: "Treballa tota l'activitat parlamentària; veu els membres però no gestiona l'espai",
    sistema: false,
    permisos: normalizeParlamentPermisos({
      composicio: "EDIT", agenda: "VIEW", plens: "EDIT", comissions: "EDIT", iniciatives: "EDIT", tramitacio: "EDIT", govern: "EDIT", preparacio: "EDIT", cerca: "VIEW",
      tauler: "EDIT", "tauler.sprints": "EDIT", membres: "VIEW", configuracio: "VIEW", sincronitzacio: "EDIT",
    }),
  },
  {
    nom: "Assessor/a",
    descripcio: "Prepara iniciatives i sessions i treballa el tauler, sense gestionar l'espai",
    sistema: false,
    permisos: normalizeParlamentPermisos({
      composicio: "EDIT", agenda: "VIEW", plens: "EDIT", comissions: "EDIT", iniciatives: "EDIT", tramitacio: "EDIT", govern: "EDIT", preparacio: "EDIT", cerca: "VIEW",
      tauler: "EDIT", membres: "VIEW", sincronitzacio: "VIEW",
    }),
  },
  {
    nom: "Consulta",
    descripcio: "Només lectura",
    sistema: false,
    permisos: normalizeParlamentPermisos({
      composicio: "VIEW", agenda: "VIEW", plens: "VIEW", comissions: "VIEW", iniciatives: "VIEW", tramitacio: "VIEW", govern: "VIEW", preparacio: "VIEW", cerca: "VIEW",
      tauler: "VIEW",
    }),
  },
];

// ─── Càrrecs ──────────────────────────────────────────────────────────────────

export const PARLAMENT_CARRECS = ["DIPUTAT", "PORTAVEU", "ASSESSOR", "PREMSA", "COORDINACIO", "ALTRE"] as const;
export type ParlamentCarrecKey = (typeof PARLAMENT_CARRECS)[number];

export const PARLAMENT_CARREC_LABELS: Record<ParlamentCarrecKey, string> = {
  DIPUTAT: "Diputat/da",
  PORTAVEU: "Portaveu",
  ASSESSOR: "Assessor/a",
  PREMSA: "Premsa",
  COORDINACIO: "Coordinació",
  ALTRE: "Altres",
};

export function isParlamentCarrec(v: unknown): v is ParlamentCarrecKey {
  return typeof v === "string" && (PARLAMENT_CARRECS as readonly string[]).includes(v);
}

// ─── Slugs ────────────────────────────────────────────────────────────────────

/** Segments que no poden ser slug (col·lisions amb rutes estàtiques presents o futures). */
const RESERVED_SLUGS = new Set(["espais", "nou", "admin", "api", "new", "crear"]);

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;

export function isValidParlamentSlug(slug: unknown): slug is string {
  return typeof slug === "string" && SLUG_RE.test(slug) && !RESERVED_SLUGS.has(slug);
}

/** "Grup Parlamentari XV" → "grup-parlamentari-xv" */
export function slugifyParlament(nom: string): string {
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

// ─── Decisions d'accés (pures) ───────────────────────────────────────────────

export interface ParlamentAccessLike {
  espai: { actiu: boolean };
  membre: unknown | null;
  permisos: ParlamentPermisos;
  clioAdmin: boolean;
}

/**
 * Permisos efectius dins d'un espai. Sense ser membre d'un espai actiu, cap
 * permís de contingut; els administradors de Clio sempre poden gestionar-lo
 * (membres, rols, configuració i auditoria) encara que no en siguin membres.
 */
export function permisosEfectiusParlament(opts: {
  rol: { sistema: boolean; permisos: unknown } | null;
  espaiActiu: boolean;
  clioAdmin: boolean;
}): ParlamentPermisos {
  let permisos = opts.rol && opts.espaiActiu ? rolPermisosParlament(opts.rol) : emptyParlamentPermisos();
  if (opts.clioAdmin) {
    permisos = { ...permisos, membres: "EDIT", rols: "EDIT", configuracio: "EDIT", auditoria: "VIEW" };
  }
  return permisos;
}

export function canParlament(access: Pick<ParlamentAccessLike, "permisos">, key: string, min: PermLevel = "VIEW"): boolean {
  return parlamentLevelAtLeast(access.permisos[key], min);
}

/** Cert si l'usuari pot entrar a l'espai (membre d'un espai actiu, o admin de Clio per gestionar-lo). */
export function canEnterParlament(access: ParlamentAccessLike): boolean {
  return (!!access.membre && access.espai.actiu) || access.clioAdmin;
}

/**
 * Pot `access` assignar (o treure) el rol amb aquests permisos? Qui gestiona
 * rols (o un admin de Clio) sí; qui només gestiona membres, només rols que no
 * superin els seus propis permisos (evita autoescalades).
 */
export function canAssignRolParlament(
  access: Pick<ParlamentAccessLike, "permisos" | "clioAdmin">,
  rol: { sistema: boolean; permisos: unknown }
): boolean {
  if (access.clioAdmin || canParlament(access, "rols", "EDIT")) return true;
  return parlamentPermisosWithin(rolPermisosParlament(rol), access.permisos);
}
