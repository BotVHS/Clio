/**
 * Permisos (abast) d'una clau MCP o d'un accés OAuth. Mòdul PUR (client i servidor).
 *
 *   { ambits: { decrets: "ESCRIPTURA", plens: "LECTURA", ... }, municipis: ["vic"] | null }
 *
 * - Un àmbit absent no dona cap accés; LECTURA dona les eines de lectura;
 *   ESCRIPTURA, les de lectura i les d'escriptura.
 * - `municipis: null` vol dir tots els municipis de l'usuari; una llista limita
 *   les eines municipals (les que reben `slug`) a aquests municipis.
 * - L'abast MAI amplia els permisos de l'usuari: només els restringeix.
 * - Les claus i els accessos OAuth anteriors (sense abast desat) tenen accés
 *   complet (PERMISOS_LEGACY) excepte els àmbits sensibles nous (reunions), que
 *   s'han d'activar explícitament (opt-in).
 *
 * Per a OAuth, l'abast es representa amb el paràmetre `scope` estàndard:
 *   "clio:decrets:write clio:plens:read clio:municipi:vic"
 */

import { AMBITS_MCP, CATALEG_EINES, INFO_AMBITS, type AmbitMcp, type InfoEina } from "./mcp-cataleg";

export type NivellAmbit = "LECTURA" | "ESCRIPTURA";

export interface PermisosMcp {
  ambits: Partial<Record<AmbitMcp, NivellAmbit>>;
  /** null = tots els municipis de l'usuari */
  municipis: string[] | null;
}

export const PERMISOS_COMPLETS: PermisosMcp = {
  ambits: Object.fromEntries(AMBITS_MCP.map((a) => [a, INFO_AMBITS[a].escriptura ? "ESCRIPTURA" : "LECTURA"])) as PermisosMcp["ambits"],
  municipis: null,
};

/** Àmbits sensibles: les claus antigues (sense abast desat) no els reben automàticament. */
export const AMBITS_OPT_IN: readonly AmbitMcp[] = ["reunions"];

/** Abast de les claus antigues (permisos = null): complet menys els àmbits opt-in. */
export const PERMISOS_LEGACY: PermisosMcp = {
  ambits: Object.fromEntries(Object.entries(PERMISOS_COMPLETS.ambits).filter(([a]) => !AMBITS_OPT_IN.includes(a as AmbitMcp))) as PermisosMcp["ambits"],
  municipis: null,
};

/** Plantilles per crear claus ràpidament a la UI */
export const PLANTILLES_PERMISOS: Array<{ id: string; label: string; descripcio: string; permisos: PermisosMcp }> = [
  {
    id: "lectura",
    label: "Només lectura (tot)",
    descripcio: "Pot consultar tot el que tu pots veure, però no pot crear, modificar ni esborrar res.",
    permisos: { ambits: Object.fromEntries(AMBITS_MCP.map((a) => [a, "LECTURA"])) as PermisosMcp["ambits"], municipis: null },
  },
  {
    id: "municipal",
    label: "Treball municipal",
    descripcio: "Plens, decrets, juntes, preparació, Base de Coneixement i mocions, amb escriptura.",
    permisos: {
      ambits: { corpus: "LECTURA", plens: "ESCRIPTURA", decrets: "ESCRIPTURA", juntes: "ESCRIPTURA", preparacio: "ESCRIPTURA", coneixement: "ESCRIPTURA", mocions: "ESCRIPTURA" },
      municipis: null,
    },
  },
  {
    id: "municipal-reunions",
    label: "Treball municipal + reunions",
    descripcio: "El mateix que «Treball municipal» més les reunions del grup (contingut sensible: transcripcions, contradiccions i perfils).",
    permisos: {
      ambits: { corpus: "LECTURA", plens: "ESCRIPTURA", decrets: "ESCRIPTURA", juntes: "ESCRIPTURA", preparacio: "ESCRIPTURA", reunions: "ESCRIPTURA", coneixement: "ESCRIPTURA", mocions: "ESCRIPTURA" },
      municipis: null,
    },
  },
  { id: "complet", label: "Accés complet", descripcio: "Tot el que tu pots fer a Clio, també escriure.", permisos: PERMISOS_COMPLETS },
];

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;

/** Valida i normalitza uns permisos rebuts (API, BD). Llença Error amb un missatge llegible. */
export function normalitzarPermisos(raw: unknown): PermisosMcp {
  if (!raw || typeof raw !== "object") throw new Error("Permisos no vàlids");
  const o = raw as { ambits?: unknown; municipis?: unknown };
  const ambits: PermisosMcp["ambits"] = {};
  if (o.ambits && typeof o.ambits === "object") {
    for (const [k, v] of Object.entries(o.ambits as Record<string, unknown>)) {
      if (!(AMBITS_MCP as readonly string[]).includes(k)) throw new Error(`Àmbit desconegut: ${k}`);
      if (v === null || v === undefined || v === "CAP") continue;
      if (v !== "LECTURA" && v !== "ESCRIPTURA") throw new Error(`Nivell no vàlid per a ${k}: ${String(v)}`);
      const ambit = k as AmbitMcp;
      ambits[ambit] = v === "ESCRIPTURA" && !INFO_AMBITS[ambit].escriptura ? "LECTURA" : v;
    }
  }
  if (!Object.keys(ambits).length) throw new Error("Cal donar accés com a mínim a un àmbit");
  let municipis: string[] | null = null;
  if (Array.isArray(o.municipis)) {
    municipis = Array.from(new Set(o.municipis.map((s) => String(s).trim().toLowerCase()).filter(Boolean)));
    if (municipis.some((s) => !SLUG_RE.test(s))) throw new Error("Hi ha municipis amb un identificador no vàlid");
    if (municipis.length > 200) throw new Error("Massa municipis");
  } else if (o.municipis !== null && o.municipis !== undefined) {
    throw new Error("`municipis` ha de ser una llista o null (tots)");
  }
  return { ambits, municipis };
}

/** Permisos desats a la BD (null → claus anteriors a l'abast: complet menys els àmbits opt-in). */
export function permisosDesats(v: unknown): PermisosMcp {
  if (v === null || v === undefined) return PERMISOS_LEGACY;
  try {
    return normalitzarPermisos(v);
  } catch {
    // Dades corruptes: mai no ampliem l'accés
    return { ambits: {}, municipis: [] };
  }
}

export function esComplet(p: PermisosMcp): boolean {
  return p.municipis === null && AMBITS_MCP.every((a) => p.ambits[a] === PERMISOS_COMPLETS.ambits[a]);
}

export function teAlgunaEscriptura(p: PermisosMcp): boolean {
  return Object.values(p.ambits).includes("ESCRIPTURA");
}

/** Àmbit efectiu d'una crida (algunes eines depenen d'un argument, p. ex. analitzar_ia_clio). */
export function ambitDeCrida(e: InfoEina, args?: Record<string, unknown>): AmbitMcp {
  if (e.ambitSegons && args) {
    const v = args[e.ambitSegons.arg];
    if (typeof v === "string" && e.ambitSegons.valors[v]) return e.ambitSegons.valors[v];
  }
  return e.ambit;
}

/** Cert si l'abast permet l'eina (sense mirar arguments). */
export function permetEina(p: PermisosMcp, e: InfoEina): boolean {
  if (e.pujada) return teAlgunaEscriptura(p);
  const ambits = e.ambitSegons ? Array.from(new Set(Object.values(e.ambitSegons.valors))) : [e.ambit];
  return ambits.some((a) => nivellPermet(p.ambits[a], e.acces));
}

function nivellPermet(n: NivellAmbit | undefined, acces: InfoEina["acces"]): boolean {
  return n === "ESCRIPTURA" || (n === "LECTURA" && acces === "LECTURA");
}

/** Comprovació d'una crida concreta: retorna el motiu del rebuig, o null si és permesa. */
export function motiuRebuig(p: PermisosMcp, nomEina: string, args: Record<string, unknown> = {}): string | null {
  const e = CATALEG_EINES[nomEina];
  if (!e) return "Eina desconeguda per al control de permisos";
  if (e.pujada) return teAlgunaEscriptura(p) ? null : "Aquesta clau no té cap permís d'escriptura";
  const ambit = ambitDeCrida(e, args);
  if (!nivellPermet(p.ambits[ambit], e.acces)) {
    const info = INFO_AMBITS[ambit];
    return e.acces === "ESCRIPTURA" && p.ambits[ambit] === "LECTURA"
      ? `Aquesta clau només té permís de LECTURA a «${info.label}»`
      : `Aquesta clau no té accés a «${info.label}»`;
  }
  // Altaveu: el `slug` opcional també és el d'un espai municipal
  const filtraSlug = INFO_AMBITS[ambit].municipal || ambit === "altaveu";
  if (filtraSlug && p.municipis && typeof args.slug === "string" && !p.municipis.includes(args.slug.toLowerCase())) {
    return `Aquesta clau no té accés al municipi «${args.slug}»`;
  }
  return null;
}

/** Lectura d'un recurs MCP (`clio://...`): cal lectura a l'àmbit i, si és municipal, el municipi. */
export function permetLectura(p: PermisosMcp, ambit: AmbitMcp, slug?: string | null): boolean {
  if (!p.ambits[ambit]) return false;
  return !(INFO_AMBITS[ambit].municipal && p.municipis && slug && !p.municipis.includes(slug.toLowerCase()));
}

/** Filtra una llista d'espais municipals pels municipis de l'abast. */
export function filtrarMunicipis<T extends { slug: string }>(p: PermisosMcp, items: T[]): T[] {
  return p.municipis ? items.filter((m) => p.municipis!.includes(m.slug.toLowerCase())) : items;
}

// ─── OAuth: `scope` ──────────────────────────────────────────────────────────

const NIVELL_SCOPE: Record<NivellAmbit, string> = { LECTURA: "read", ESCRIPTURA: "write" };

/** Tots els valors de `scope` que admet Clio (per a les metadades OAuth). */
export const SCOPES_SUPORTATS: string[] = AMBITS_MCP.flatMap((a) =>
  INFO_AMBITS[a].escriptura ? [`clio:${a}:read`, `clio:${a}:write`] : [`clio:${a}:read`]
);

export function permisosAScope(p: PermisosMcp): string {
  return [
    ...AMBITS_MCP.filter((a) => p.ambits[a]).map((a) => `clio:${a}:${NIVELL_SCOPE[p.ambits[a]!]}`),
    ...(p.municipis ?? []).map((s) => `clio:municipi:${s}`),
  ].join(" ");
}

/**
 * `scope` OAuth → permisos. Sense cap scope `clio:` (clients que no en demanen,
 * o tokens anteriors) → accés complet llevat dels àmbits opt-in. Els scopes desconeguts s'ignoren.
 */
export function scopeAPermisos(scope: string | null | undefined): PermisosMcp {
  const parts = (scope ?? "").split(/\s+/).filter((s) => s.startsWith("clio:"));
  if (!parts.length) return PERMISOS_LEGACY;
  const ambits: PermisosMcp["ambits"] = {};
  const municipis: string[] = [];
  for (const s of parts) {
    const [, a, b] = s.split(":");
    if (a === "municipi" && b && SLUG_RE.test(b)) municipis.push(b);
    else if ((AMBITS_MCP as readonly string[]).includes(a) && (b === "read" || b === "write")) {
      const ambit = a as AmbitMcp;
      const nivell: NivellAmbit = b === "write" && INFO_AMBITS[ambit].escriptura ? "ESCRIPTURA" : "LECTURA";
      if (ambits[ambit] !== "ESCRIPTURA") ambits[ambit] = nivell;
    }
  }
  if (!Object.keys(ambits).length) return { ambits: {}, municipis: [] };
  return { ambits, municipis: municipis.length ? Array.from(new Set(municipis)) : null };
}

/** Resum curt per a la UI: «Lectura: 5 àmbits · Escriptura: 2 · 1 municipi» */
export function resumPermisos(p: PermisosMcp): string {
  if (esComplet(p)) return "Accés complet";
  if (p.municipis === null && AMBITS_MCP.every((a) => p.ambits[a] === PERMISOS_LEGACY.ambits[a])) return "Accés complet excepte les reunions";
  const l = AMBITS_MCP.filter((a) => p.ambits[a] === "LECTURA").length;
  const e = AMBITS_MCP.filter((a) => p.ambits[a] === "ESCRIPTURA").length;
  const parts = [e ? `escriptura a ${e} àmbit${e > 1 ? "s" : ""}` : null, l ? `lectura a ${l} àmbit${l > 1 ? "s" : ""}` : null].filter(Boolean);
  const m = p.municipis ? `${p.municipis.length} municipi${p.municipis.length === 1 ? "" : "s"}` : "tots els municipis";
  return `${parts.join(", ") || "sense accés"} · ${m}`;
}
