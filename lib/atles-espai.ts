/**
 * Atles dins d'un espai municipal — part PURA (testejable, sense BD).
 *
 * Un espai municipal vinculat a un municipi de l'Atles (EspaiMunicipal.municipiIne)
 * pot treballar l'organització del partit d'AQUEST municipi amb els permisos de l'espai
 * (claus `atles`, `atles.contactes` i `atles.vincle` de lib/municipi-permissions.ts),
 * encara que l'usuari no tingui cap permís global `atles.*` (o sigui un compte
 * municipiOnly).
 *
 *  - Permisos: es tradueixen els nivells de l'espai als permisos efectius de l'Atles.
 *    Importar, exportar i configurar el catàleg queden sempre fora.
 *  - Abast: només el subarbre del municipi vinculat (a Barcelona, també els districtes
 *    i barris). Mai l'abast total: un espai sense vincle no té abast.
 *  - Rutes: només un subconjunt de l'API de l'Atles és accessible des de l'espai.
 */

import type { MunicipiPermisos } from "./municipi-permissions";
import type { PermisosAtlesEfectius, Nivell } from "./atles-privacitat";
import { idMunicipi, type AbastAtles, type ArbreAmbits } from "./atles-ambits";

const ORDRE: Record<Nivell, number> = { NONE: 0, VIEW: 1, EDIT: 2 };
const niv = (v: string | undefined): Nivell => (v === "EDIT" || v === "VIEW" ? v : "NONE");

/** Permisos efectius de l'Atles d'un membre de l'espai. */
export function permisosAtlesDeEspai(p: MunicipiPermisos): PermisosAtlesEfectius {
  const base = niv(p["atles"]);
  const contactes = base === "NONE" ? "NONE" : niv(p["atles.contactes"]);
  return {
    atles: base,
    organs: base,
    candidatures: base,
    persones: contactes,
    importar: false,
    exportar: false,
    configuracio: false,
  };
}

/** Nivell que dona el permís efectiu per a una clau del catàleg global (`guarda(clau)`). */
export function nivellClauAtles(perm: PermisosAtlesEfectius, clau: string): Nivell {
  switch (clau) {
    case "atles":
      return perm.atles;
    case "atles.organs":
      return perm.organs;
    case "atles.candidatures":
      return perm.candidatures;
    case "atles.persones":
      return perm.persones;
    case "atles.importar":
      return perm.importar ? "EDIT" : "NONE";
    case "atles.exportar":
      return perm.exportar ? "EDIT" : "NONE";
    case "atles.configuracio":
      return perm.configuracio ? "EDIT" : "NONE";
    default:
      return "NONE";
  }
}

export function nivellSuficient(n: Nivell, min: Nivell): boolean {
  return ORDRE[n] >= ORDRE[min];
}

/**
 * Abast de l'espai: el municipi vinculat i els seus descendents (districtes i barris de
 * Barcelona). Retorna null si no hi ha vincle o el municipi no és a l'arbre: mai
 * l'abast total.
 */
export function abastEspai(arbre: ArbreAmbits, municipiIne: string | null | undefined, edicio: boolean): Extract<AbastAtles, { total: false }> | null {
  if (!municipiIne || !/^\d{5}$/.test(municipiIne)) return null;
  const arrel = idMunicipi(municipiIne);
  if (!arbre.nodes.has(arrel)) return null;
  const visibles = new Set(arbre.descendents(arrel));
  visibles.add(arrel);
  return { total: false, visibles, editables: edicio ? new Set(visibles) : new Set<string>(), arrels: [arrel] };
}

// ─── Rutes de l'API de l'Atles accessibles des de l'espai ─────────────────────

export type MetodeHttp = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/**
 * Patrons (relatius a /api/atles/) i mètodes permesos. `:id` és un segment qualsevol.
 * Les rutes globals (mapa, rànquings, importació, exportació, configuració, abast…)
 * no hi són: dins de l'espai no tenen sentit o revelarien dades d'altres municipis.
 */
export const RUTES_ESPAI: ReadonlyArray<{ patro: string; metodes: ReadonlyArray<MetodeHttp> }> = [
  // Mapa: els àmbits de fora de l'abast arriben marcats `fora` i sense dades (minimapa)
  { patro: "mapa", metodes: ["GET"] },
  { patro: "ambits", metodes: ["GET"] },
  { patro: "ambits/:id", metodes: ["GET"] },
  { patro: "ambits/:id/implantacio", metodes: ["PATCH"] },
  { patro: "ambits/:id/historial", metodes: ["GET"] },
  { patro: "ambits/:id/fills", metodes: ["GET"] },
  { patro: "organs", metodes: ["GET", "POST"] },
  { patro: "organs/:id", metodes: ["GET", "PATCH", "DELETE"] },
  { patro: "organs/:id/carrecs", metodes: ["POST"] },
  // Organigrama de l'òrgan: a més, el gestor exigeix el permís global d'organigrames
  { patro: "organs/:id/organigrama", metodes: ["POST"] },
  { patro: "carrecs", metodes: ["GET", "POST"] },
  { patro: "carrecs/:id", metodes: ["PATCH", "DELETE"] },
  { patro: "persones", metodes: ["GET", "POST"] },
  { patro: "persones/:id", metodes: ["GET", "PATCH"] },
  { patro: "persones/:id/contacte", metodes: ["GET"] },
  { patro: "eleccions", metodes: ["GET"] },
  { patro: "calendari", metodes: ["GET"] },
  { patro: "configuracio", metodes: ["GET"] },
  { patro: "candidatures", metodes: ["GET", "POST"] },
  { patro: "candidatures/:id", metodes: ["GET", "PATCH"] },
  { patro: "candidatures/:id/candidats", metodes: ["PUT"] },
  { patro: "simulador", metodes: ["POST"] },
  { patro: "necessitats", metodes: ["GET"] },
  { patro: "regidors", metodes: ["GET", "POST"] },
  { patro: "regidors/:id", metodes: ["PATCH", "DELETE"] },
  { patro: "regidors/sincronitza", metodes: ["POST"] },
  { patro: "objectius", metodes: ["GET", "POST"] },
  { patro: "objectius/:id", metodes: ["PATCH", "DELETE"] },
  { patro: "activitats", metodes: ["GET", "POST"] },
  { patro: "activitats/:id", metodes: ["PATCH", "DELETE"] },
  { patro: "recomptes", metodes: ["GET"] },
  { patro: "alertes", metodes: ["GET"] },
  { patro: "alertes/gestio", metodes: ["PATCH"] },
];

export interface RutaResolta {
  patro: string;
  params: Record<string, string>;
}

/**
 * Resol un camí (segments després de /atles/) contra RUTES_ESPAI. Els segments literals
 * tenen prioritat sobre `:id` (p. ex. "regidors/sincronitza" abans que "regidors/:id").
 * Retorna null si la ruta no existeix i "METODE" si existeix però no admet el mètode.
 */
export function resolRutaEspai(segments: ReadonlyArray<string>, metode: string): RutaResolta | null | "METODE" {
  if (!segments.length || segments.some((s) => !s || s.length > 200)) return null;
  let millor: { patro: string; params: Record<string, string>; literals: number; metodes: ReadonlyArray<MetodeHttp> } | null = null;
  for (const r of RUTES_ESPAI) {
    const parts = r.patro.split("/");
    if (parts.length !== segments.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    let literals = 0;
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].startsWith(":")) params[parts[i].slice(1)] = segments[i];
      else if (parts[i] === segments[i]) literals++;
      else {
        ok = false;
        break;
      }
    }
    if (ok && (!millor || literals > millor.literals)) millor = { patro: r.patro, params, literals, metodes: r.metodes };
  }
  if (!millor) return null;
  if (!millor.metodes.includes(metode as MetodeHttp)) return "METODE";
  return { patro: millor.patro, params: millor.params };
}

// ─── Vinculació ───────────────────────────────────────────────────────────────

/** Nom d'espai → text per proposar el municipi ("Ajuntament de Vic" → "Vic"). */
export function textMunicipiDeEspai(nom: string): string {
  return nom
    .replace(/^\s*(ajuntament|consistori|grup municipal|espai|municipi)\s+(de\s+|d['’]\s*)?/i, "")
    .replace(/\s*\(.*\)\s*$/, "")
    .trim();
}

/** Municipi oficial (per al selector de vinculació). */
export interface AtlesMunicipiOpcio {
  ine: string;
  nom: string;
  comarca: string;
  poblacio: number | null;
  /** Ja vinculat a un altre espai (un municipi només pot estar vinculat a un espai) */
  ocupat: boolean;
}

/** GET /api/municipi/[slug]/atles/vincle */
export interface AtlesVincleEstat {
  vinculat: null | { ine: string; nom: string; comarca: string; vegueria: string; poblacio: number | null; ambitId: string };
  /**
   * Pot vincular l'espai ara mateix (PUT) amb algun dels municipis oferts. Un membre amb
   * `atles.vincle` només pot fer el primer vincle, amb la proposta del nom de l'espai
   * (vegeu potVincularEspai); triar qualsevol municipi o canviar-lo queda reservat a
   * `vincleLliure`.
   */
  potVincular: boolean;
  /** Té el permís d'espai `atles.vincle` (o és administrador de Clio) */
  permisVincle: boolean;
  /** Pot desvincular l'espai (DELETE) */
  potDesvincular: boolean;
  /** Pot triar qualsevol municipi i canviar el vincle (administrador de Clio o de l'Atles) */
  vincleLliure: boolean;
  /** Si es desvincula, el mateix usuari el podrà tornar a vincular (lliure o hi ha proposta) */
  potRevincular: boolean;
  /** Pot treballar l'organització des de l'espai (permís d'espai `atles`) */
  potVeure: boolean;
  potEditar: boolean;
  /** Té accés a l'Atles global de Clio (per enllaçar a la fitxa de l'Atles) */
  atlesGlobal: boolean;
  /**
   * Proposta automàtica a partir del nom de l'espai (si no està vinculat). Sense
   * `vincleLliure`, només el municipi que hi correspon sense ambigüitat.
   */
  propostes: AtlesMunicipiOpcio[];
  /** Resultats de la cerca (?q=; només amb `vincleLliure`) */
  resultats?: AtlesMunicipiOpcio[];
}

// ─── Client: reescriptura d'URL i enllaços dins de l'espai ─────────────────────

/**
 * Reescriu una URL de l'API de l'Atles (/api/atles/…) cap a la de l'espai
 * (`${apiBase}/atles/…`). Accepta rutes relatives i absolutes del mateix origen; la
 * resta es retorna sense canvis.
 */
export function reescriuUrlAtles(url: string, apiBase: string, origen?: string): string {
  let ruta = url;
  if (origen && url.startsWith(origen)) ruta = url.slice(origen.length);
  if (ruta === "/api/atles" || ruta.startsWith("/api/atles/") || ruta.startsWith("/api/atles?")) {
    return `${origen && url.startsWith(origen) ? origen : ""}${apiBase}/atles${ruta.slice("/api/atles".length)}`;
  }
  return url;
}

/** Àmbit dins del subarbre de l'espai (municipi vinculat, districtes i barris). */
export function ambitDinsEspai(ambitId: string, municipiIne: string): boolean {
  const arrel = idMunicipi(municipiIne);
  return ambitId === arrel || ambitId.startsWith(`${arrel}-`);
}

/**
 * Què fer amb un enllaç de les fitxes de l'Atles dins de l'espai:
 *  - "espai": una fitxa del subarbre → es mostra dins de l'espai (`ambit`, `pestanya`);
 *  - "global": deixar-lo anar a l'Atles de Clio (només si l'usuari hi té accés);
 *  - "bloca": no navegar.
 */
export function destiEnllacAtles(
  href: string,
  opts: { municipiIne: string; atlesGlobal: boolean; clioUser: boolean }
): { tipus: "espai"; ambit: string; pestanya: string | null } | { tipus: "global" } | { tipus: "bloca" } | null {
  let u: URL;
  try {
    u = new URL(href, "http://x");
  } catch {
    return null;
  }
  if (u.pathname.startsWith("/organigrama")) return opts.clioUser ? { tipus: "global" } : { tipus: "bloca" };
  if (u.pathname !== "/atles" && !u.pathname.startsWith("/atles/")) return null;
  const m = u.pathname.match(/^\/atles\/ambit\/([^/]+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (ambitDinsEspai(id, opts.municipiIne)) return { tipus: "espai", ambit: id, pestanya: u.searchParams.get("pestanya") };
  }
  return opts.atlesGlobal ? { tipus: "global" } : { tipus: "bloca" };
}

/**
 * Qui pot VINCULAR l'espai amb un municipi de l'Atles. El vincle decideix de quin municipi
 * es veuen les dades del partit (afiliats i, amb atles.contactes, el seu contacte): si un
 * membre de l'espai pogués triar qualsevol municipi, podria llegir les dades d'un altre.
 *  - Administradors de Clio i administradors globals de l'Atles (atles.configuracio): sempre.
 *  - Membre amb atles.vincle: només el primer vincle i només amb el municipi que correspon
 *    sense ambigüitat al nom de l'espai (el nom només el canvien els administradors de Clio).
 */
export function potVincularEspai(
  o: { clioAdmin: boolean; adminAtlesGlobal: boolean; permisVincle: boolean; actual: string | null; proposta: string | null },
  desti: string
): boolean {
  if (o.clioAdmin || o.adminAtlesGlobal) return true;
  if (!o.permisVincle) return false;
  return !o.actual && !!o.proposta && desti === o.proposta;
}
