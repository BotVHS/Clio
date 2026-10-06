/**
 * Motor de permisos efectius dels espais parlamentaris (v2) — part PURA.
 *
 * Sense BD ni sessió: rep l'usuari, el membre (rols assignats, overrides,
 * àmbits, vigència, suspensió) i calcula, per a cada acció del catàleg
 * (lib/parlament-permisos-contracte.ts), si està permesa, amb quin àmbit i per
 * què (explicador). Testejat a __tests__/parlament-permisos-motor.test.ts.
 *
 * Ordre d'avaluació d'una acció:
 *   1. MASTER → permès sempre.
 *   2. Administrador de Clio → gestió de l'espai (membres, rols, configuració,
 *      auditoria, sincronització) permesa sempre.
 *   3. Espai inactiu, no membre, suspès o fora de vigència → denegat.
 *   4. Concessions: cada rol assignat vigent (nivell de la funcionalitat o
 *      excepció PERMET del rol) i cada override PERMET vigent.
 *   5. Denegacions explícites: excepció DENEGA d'un rol o override DENEGA. Una
 *      denegació sense àmbit GUANYA sempre; amb àmbit, exclou aquell àmbit.
 *   6. Àmbit del membre: restringeix totes les concessions.
 *   7. Regla PARE: sense `<f>.veure`, cap altra acció de `f`.
 */

import {
  ACCIONS,
  ACCIO_PER_CLAU,
  FUNCIONALITATS,
  FUNCIONALITAT_PER_CLAU,
  NIVELL_INFO,
  NIVELL_ORDRE,
  esNivellPermis,
  funcionalitatDe,
  type AccioDef,
  type Ambit,
  type AmbitEfectiu,
  type ContextPermis,
  type DimensioAmbit,
  type EfecteExcepcio,
  type Explicacio,
  type FuncionalitatDef,
  type ModeAcces,
  type NivellPermis,
  type PasExplicacio,
  type PermisosEfectiusDTO,
  type PermisosRolV2,
} from "./parlament-permisos-contracte";

// ─── Normalització dels permisos d'un rol ────────────────────────────────────

/** Nivell més alt de `f` que no supera `n` (els nivells no declarats es retallen avall). */
export function retallaNivell(f: FuncionalitatDef, n: NivellPermis): NivellPermis {
  let out: NivellPermis = "CAP";
  for (const l of f.nivells) if (NIVELL_ORDRE[l] <= NIVELL_ORDRE[n] && NIVELL_ORDRE[l] >= NIVELL_ORDRE[out]) out = l;
  return out;
}

export function nivellMaxim(f: FuncionalitatDef): NivellPermis {
  return f.nivells[f.nivells.length - 1] ?? "CAP";
}

/** Claus del catàleg antic que només admetien NONE/EDIT (un VIEW antic era invàlid → NONE). */
const LEGACY_SENSE_VIEW = new Set(["rols"]);

/** Cert si el JSON guardat és del format antic ({ clau: NONE|VIEW|EDIT }). */
export function esPermisosLegacy(raw: unknown): boolean {
  return !!raw && typeof raw === "object" && !Array.isArray(raw) && (raw as { v?: unknown }).v !== 2;
}

/**
 * Normalitza qualsevol JSON de permisos de rol (v2 o antic) a PermisosRolV2
 * complet i vàlid: totes les funcionalitats amb nivell, nivells retallats als
 * declarats, excepcions només sobre accions conegudes.
 */
export function normalitzaPermisosRol(raw: unknown): PermisosRolV2 {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const nivells: Record<string, NivellPermis> = {};
  const accions: Record<string, EfecteExcepcio> = {};

  if (src.v === 2) {
    const n = src.nivells && typeof src.nivells === "object" ? (src.nivells as Record<string, unknown>) : {};
    for (const f of FUNCIONALITATS) {
      const v = n[f.clau];
      nivells[f.clau] = esNivellPermis(v) ? retallaNivell(f, v) : "CAP";
    }
    const a = src.accions && typeof src.accions === "object" ? (src.accions as Record<string, unknown>) : {};
    for (const [k, v] of Object.entries(a)) {
      if (k in ACCIO_PER_CLAU && (v === "PERMET" || v === "DENEGA")) accions[k] = v;
    }
  } else {
    for (const f of FUNCIONALITATS) {
      const v = src[f.clau];
      let n: NivellPermis = "CAP";
      if (v === "VIEW") n = LEGACY_SENSE_VIEW.has(f.clau) ? "CAP" : retallaNivell(f, "VEURE");
      else if (v === "EDIT") {
        if (f.clau === "tauler") n = src["tauler.sprints"] === "EDIT" ? "GESTIONAR" : "EDITAR";
        // plens i comissions van tenir GESTIONAR després (anàlisi IA): un EDIT antic no el concedeix
        else if (f.clau === "plens" || f.clau === "comissions") n = "EDITAR";
        else n = nivellMaxim(f);
      }
      nivells[f.clau] = n;
    }
  }
  return Object.keys(accions).length ? { v: 2, nivells, accions } : { v: 2, nivells };
}

/** Valida l'entrada de l'API (claus i valors coneguts). */
export function esPermisosRolInputValid(raw: unknown): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(r)) if (k !== "nivells" && k !== "accions" && k !== "v") return false;
  if (r.nivells !== undefined) {
    if (!r.nivells || typeof r.nivells !== "object" || Array.isArray(r.nivells)) return false;
    for (const [k, v] of Object.entries(r.nivells as Record<string, unknown>)) {
      const f = FUNCIONALITAT_PER_CLAU[k];
      if (!f || !esNivellPermis(v) || !f.nivells.includes(v)) return false;
    }
  }
  if (r.accions !== undefined) {
    if (!r.accions || typeof r.accions !== "object" || Array.isArray(r.accions)) return false;
    for (const [k, v] of Object.entries(r.accions as Record<string, unknown>)) {
      if (!(k in ACCIO_PER_CLAU) || (v !== "PERMET" && v !== "DENEGA")) return false;
    }
  }
  return true;
}

export function permisosRolComplets(): PermisosRolV2 {
  return { v: 2, nivells: Object.fromEntries(FUNCIONALITATS.map((f) => [f.clau, nivellMaxim(f)])) };
}

export function permisosRolBuits(): PermisosRolV2 {
  return { v: 2, nivells: Object.fromEntries(FUNCIONALITATS.map((f) => [f.clau, "CAP" as NivellPermis])) };
}

/** Permisos efectius d'un rol guardat (el de sistema, sempre complets). */
export function permisosDeRol(rol: { sistema: boolean; permisos: unknown }): PermisosRolV2 {
  return rol.sistema ? permisosRolComplets() : normalitzaPermisosRol(rol.permisos);
}

/** Accions que concedeix un rol per si sol (amb excepcions i regla PARE). */
export function accionsDeRol(rol: { sistema: boolean; permisos: unknown }): string[] {
  const p = permisosDeRol(rol);
  const concedeix = (a: AccioDef): boolean => {
    const exc = p.accions?.[a.clau];
    if (exc === "DENEGA") return false;
    if (exc === "PERMET") return true;
    return NIVELL_ORDRE[p.nivells[funcionalitatDe(a.clau)] ?? "CAP"] >= NIVELL_ORDRE[a.nivellMinim];
  };
  return ACCIONS.filter((a) => concedeix(a) && (!teAccioVeure(a) || concedeix(ACCIO_PER_CLAU[veureDe(a)]))).map((a) => a.clau);
}

function veureDe(a: AccioDef): string {
  return `${funcionalitatDe(a.clau)}.veure`;
}
function teAccioVeure(a: AccioDef): boolean {
  return a.clau !== veureDe(a) && veureDe(a) in ACCIO_PER_CLAU;
}

// ─── Àmbits ───────────────────────────────────────────────────────────────────

export function normalitzaAmbit(raw: unknown): Ambit | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const llista = (v: unknown) =>
    Array.isArray(v) ? Array.from(new Set(v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim().slice(0, 40)))).slice(0, 200) : [];
  const organs = llista(r.organs);
  const tipologies = llista(r.tipologies);
  if (!organs.length && !tipologies.length) return null;
  return { ...(organs.length ? { organs } : {}), ...(tipologies.length ? { tipologies } : {}) };
}

/** Àmbit restringit en alguna de les dimensions que admet la funcionalitat. */
function ambitRellevant(ambit: Ambit | null | undefined, dims: DimensioAmbit[]): Ambit | null {
  if (!ambit) return null;
  const out: Ambit = {};
  if (dims.includes("organ") && ambit.organs?.length) out.organs = ambit.organs;
  if (dims.includes("tipologia") && ambit.tipologies?.length) out.tipologies = ambit.tipologies;
  return out.organs || out.tipologies ? out : null;
}

function llistaCtx(v: string | string[] | null | undefined): string[] {
  if (v == null) return [];
  return (Array.isArray(v) ? v : [v]).filter((x) => typeof x === "string" && x !== "");
}

/**
 * Encaix d'un context amb un àmbit. Una dimensió que el context no informa
 * compta com a encaix si `absentEncaixa` (concessions: el filtre es fa després)
 * i com a no-encaix si no (denegacions amb àmbit: només s'apliquen a l'objecte concret).
 */
function encaixa(ambit: Ambit | null, ctx: ContextPermis | undefined, absentEncaixa: boolean): boolean {
  if (!ambit) return true;
  const checks: boolean[] = [];
  if (ambit.organs?.length) {
    const o = llistaCtx(ctx?.organ);
    checks.push(o.length ? o.some((x) => ambit.organs!.includes(x)) : absentEncaixa);
  }
  if (ambit.tipologies?.length) {
    const t = llistaCtx(ctx?.tipologia);
    checks.push(t.length ? t.some((x) => ambit.tipologies!.some((p) => x === p || x.startsWith(p))) : absentEncaixa);
  }
  return checks.every(Boolean);
}

function intersecciona(a: string[] | null, b: string[] | null): string[] | null {
  if (a === null) return b;
  if (b === null) return a;
  return a.filter((x) => b.includes(x));
}

function uneix(a: string[] | null, b: string[] | null): string[] | null {
  if (a === null || b === null) return null;
  return Array.from(new Set([...a, ...b]));
}

/** Cert si `target` (el que es vol atorgar) cap dins de `actor` (el que té qui l'atorga). */
export function ambitDinsDe(target: Ambit | null, actor: AmbitEfectiu | null): boolean {
  if (!actor) return true;
  const dins = (t: string[] | undefined, a: string[] | null, excl: string[]) => {
    if (a === null) return !(t ?? []).some((x) => excl.includes(x)) && (excl.length === 0 || !!t?.length);
    return !!t?.length && t.every((x) => a.includes(x) && !excl.includes(x));
  };
  return dins(target?.organs, actor.organs, actor.organsExclosos) && dins(target?.tipologies, actor.tipologies, actor.tipologiesExcloses);
}

// ─── Entrada del motor ───────────────────────────────────────────────────────

type DataLike = Date | string | null | undefined;

export interface RolMotor {
  id: string;
  nom: string;
  sistema: boolean;
  prioritat?: number;
  permisos: unknown;
}

export interface AssignacioMotor {
  id?: string | null;
  rol: RolMotor;
  ambit?: unknown;
  validDesde?: DataLike;
  validFins?: DataLike;
}

export interface OverrideMotor {
  id: string;
  clau: string;
  efecte: EfecteExcepcio | string;
  nivell?: NivellPermis | string | null;
  ambit?: unknown;
  validDesde?: DataLike;
  validFins?: DataLike;
}

export interface MembreMotor {
  id: string;
  suspes?: boolean;
  ambit?: unknown;
  validDesde?: DataLike;
  validFins?: DataLike;
  assignacions: AssignacioMotor[];
  overrides?: OverrideMotor[];
}

export interface EntradaMotor {
  master: boolean;
  clioAdmin: boolean;
  espaiActiu: boolean;
  membre: MembreMotor | null;
  /** Moment de l'avaluació (per defecte, ara) */
  ara?: Date;
}

/** Funcionalitats que un administrador de Clio sempre pot gestionar. */
export const FUNCIONALITATS_CLIO_ADMIN = new Set(["membres", "rols", "configuracio", "auditoria", "sincronitzacio"]);

function aData(d: DataLike): Date | null {
  if (!d) return null;
  const x = d instanceof Date ? d : new Date(d);
  return Number.isNaN(x.getTime()) ? null : x;
}

/** Cert si `ara` és dins de [desde, fins] (extrems oberts si són null). */
export function dinsVigencia(desde: DataLike, fins: DataLike, ara: Date = new Date()): boolean {
  const a = aData(desde);
  const b = aData(fins);
  return (!a || a.getTime() <= ara.getTime()) && (!b || b.getTime() >= ara.getTime());
}

function fmtData(d: DataLike): string {
  const x = aData(d);
  return x ? x.toISOString().slice(0, 10) : "—";
}

function descriuAmbit(a: Ambit | null): string {
  if (!a) return "";
  const parts: string[] = [];
  if (a.organs?.length) parts.push(`òrgans ${a.organs.join(", ")}`);
  if (a.tipologies?.length) parts.push(`tipologies ${a.tipologies.join(", ")}`);
  return parts.length ? ` (només ${parts.join(" i ")})` : "";
}

// ─── Avaluació d'una acció ───────────────────────────────────────────────────

interface Resultat {
  permes: boolean;
  ambit: AmbitEfectiu | null;
  passos: PasExplicacio[];
}

/**
 * Avalua una acció. Sense `ctx`, decideix si l'acció és permesa en algun àmbit
 * i en retorna l'àmbit efectiu (per filtrar llistes). Amb `ctx`, decideix per
 * a l'objecte concret (òrgan/tipologia).
 */
export function avaluaAccio(entrada: EntradaMotor, accio: string, ctx?: ContextPermis): Resultat {
  const def = ACCIO_PER_CLAU[accio];
  const passos: PasExplicacio[] = [];
  if (!def) return { permes: false, ambit: null, passos: [{ tipus: "RESULTAT", efecte: "DENEGA", text: `Acció desconeguda: ${accio}` }] };
  const fclau = funcionalitatDe(accio);
  const f = FUNCIONALITAT_PER_CLAU[fclau];
  const dims = f.abast ?? [];
  const ara = entrada.ara ?? new Date();

  if (entrada.master) {
    passos.push({ tipus: "MASTER", efecte: "PERMET", text: "Usuari MASTER: accés complet a tot" });
    return { permes: true, ambit: null, passos };
  }
  if (entrada.clioAdmin && FUNCIONALITATS_CLIO_ADMIN.has(fclau)) {
    passos.push({ tipus: "CLIO_ADMIN", efecte: "PERMET", text: "Administrador de Clio: gestió completa de l'espai" });
    return { permes: true, ambit: null, passos };
  }
  if (entrada.clioAdmin) {
    passos.push({ tipus: "CLIO_ADMIN", efecte: "NEUTRE", text: "Administrador de Clio: el contingut depèn de ser-ne membre" });
  }
  if (!entrada.espaiActiu) {
    passos.push({ tipus: "ESPAI_INACTIU", efecte: "DENEGA", text: "L'espai està desactivat" });
    return { permes: false, ambit: null, passos };
  }
  const m = entrada.membre;
  if (!m) {
    passos.push({ tipus: "NO_MEMBRE", efecte: "DENEGA", text: "No és membre de l'espai" });
    return { permes: false, ambit: null, passos };
  }
  if (m.suspes) {
    passos.push({ tipus: "SUSPES", efecte: "DENEGA", text: "El membre està suspès", font: { tipus: "membre", id: m.id } });
    return { permes: false, ambit: null, passos };
  }
  if (!dinsVigencia(m.validDesde, m.validFins, ara)) {
    passos.push({
      tipus: "FORA_DE_VIGENCIA",
      efecte: "DENEGA",
      text: `L'accés del membre és vigent del ${fmtData(m.validDesde)} al ${fmtData(m.validFins)}`,
      font: { tipus: "membre", id: m.id },
    });
    return { permes: false, ambit: null, passos };
  }

  const concessions: Array<Ambit | null> = [];
  const denegacions: Array<Ambit | null> = [];

  for (const as of m.assignacions) {
    const rol = as.rol;
    const font = { tipus: "rol" as const, id: rol.id, nom: rol.nom };
    if (!dinsVigencia(as.validDesde, as.validFins, ara)) {
      passos.push({ tipus: "FORA_DE_VIGENCIA", efecte: "IGNORAT", text: `Rol «${rol.nom}» fora de vigència (${fmtData(as.validDesde)} – ${fmtData(as.validFins)})`, font });
      continue;
    }
    const p = permisosDeRol(rol);
    const nivell = p.nivells[fclau] ?? "CAP";
    const ambit = ambitRellevant(normalitzaAmbit(as.ambit), dims);
    const exc = p.accions?.[accio];
    if (exc === "DENEGA") {
      denegacions.push(ambit);
      passos.push({ tipus: "ROL_EXCEPCIO", efecte: "DENEGA", text: `Rol «${rol.nom}» denega expressament «${def.label}»${descriuAmbit(ambit)}`, font, ambit });
    } else if (exc === "PERMET") {
      concessions.push(ambit);
      passos.push({ tipus: "ROL_EXCEPCIO", efecte: "PERMET", text: `Rol «${rol.nom}» permet expressament «${def.label}»${descriuAmbit(ambit)}`, font, ambit });
    } else if (NIVELL_ORDRE[nivell] >= NIVELL_ORDRE[def.nivellMinim]) {
      concessions.push(ambit);
      passos.push({
        tipus: "ROL",
        efecte: "PERMET",
        text: `Rol «${rol.nom}» dona ${NIVELL_INFO[nivell].label} a ${f.label}${descriuAmbit(ambit)}`,
        font,
        nivell,
        ambit,
      });
    } else {
      passos.push({
        tipus: "ROL",
        efecte: "NEUTRE",
        text: `Rol «${rol.nom}» dona ${NIVELL_INFO[nivell].label} a ${f.label} (cal ${NIVELL_INFO[def.nivellMinim].label})`,
        font,
        nivell,
      });
    }
  }

  for (const o of m.overrides ?? []) {
    const esAccioO = o.clau === accio;
    const esFuncO = o.clau === fclau;
    if (!esAccioO && !esFuncO) continue;
    const font = { tipus: "override" as const, id: o.id };
    if (!dinsVigencia(o.validDesde, o.validFins, ara)) {
      passos.push({ tipus: "OVERRIDE", efecte: "IGNORAT", text: `Excepció sobre «${o.clau}» fora de vigència`, font });
      continue;
    }
    const ambit = ambitRellevant(normalitzaAmbit(o.ambit), dims);
    let efecte: "PERMET" | "DENEGA" | null = null;
    if (esAccioO) efecte = o.efecte === "DENEGA" ? "DENEGA" : "PERMET";
    else {
      const n = esNivellPermis(o.nivell) ? o.nivell : o.efecte === "DENEGA" ? "CAP" : nivellMaxim(f);
      if (o.efecte === "DENEGA") efecte = NIVELL_ORDRE[def.nivellMinim] > NIVELL_ORDRE[n] ? "DENEGA" : null;
      else efecte = NIVELL_ORDRE[n] >= NIVELL_ORDRE[def.nivellMinim] ? "PERMET" : null;
    }
    if (!efecte) {
      passos.push({ tipus: "OVERRIDE", efecte: "NEUTRE", text: `Excepció sobre ${f.label} no afecta «${def.label}»`, font });
      continue;
    }
    (efecte === "PERMET" ? concessions : denegacions).push(ambit);
    passos.push({
      tipus: "OVERRIDE",
      efecte,
      text: `Excepció del membre: ${efecte === "PERMET" ? "permet" : "denega"} «${esAccioO ? def.label : f.label}»${
        esFuncO && o.nivell ? ` (nivell ${NIVELL_INFO[o.nivell as NivellPermis]?.label ?? o.nivell})` : ""
      }${descriuAmbit(ambit)}`,
      font,
      ambit,
    });
  }

  const ambitMembre = ambitRellevant(normalitzaAmbit(m.ambit), dims);

  // Denegació sense àmbit: guanya sempre
  if (denegacions.some((d) => d === null)) {
    passos.push({ tipus: "RESULTAT", efecte: "DENEGA", text: "Una denegació explícita sense àmbit guanya sobre qualsevol concessió" });
    return { permes: false, ambit: null, passos };
  }
  if (!concessions.length) {
    passos.push({ tipus: "RESULTAT", efecte: "DENEGA", text: "Cap rol ni excepció no concedeix aquesta acció" });
    return { permes: false, ambit: null, passos };
  }

  // Context concret
  if (ctx) {
    const d = denegacions.find((x) => encaixa(x, ctx, false));
    if (d) {
      passos.push({ tipus: "AMBIT", efecte: "DENEGA", text: `Denegada per a aquest objecte${descriuAmbit(d)}`, ambit: d });
      return { permes: false, ambit: null, passos };
    }
    if (ambitMembre && !encaixa(ambitMembre, ctx, true)) {
      passos.push({ tipus: "AMBIT", efecte: "DENEGA", text: `Fora de l'àmbit del membre${descriuAmbit(ambitMembre)}`, ambit: ambitMembre, font: { tipus: "membre", id: m.id } });
      return { permes: false, ambit: null, passos };
    }
    if (!concessions.some((c) => encaixa(c, ctx, true))) {
      passos.push({ tipus: "AMBIT", efecte: "DENEGA", text: "Cap concessió no inclou aquest òrgan o tipologia" });
      return { permes: false, ambit: null, passos };
    }
  }

  // Àmbit efectiu (unió de concessions ∩ àmbit del membre, menys exclusions)
  let organs: string[] | null = [];
  let tipologies: string[] | null = [];
  for (const c of concessions) {
    organs = uneix(organs, c?.organs?.length ? c.organs : null);
    tipologies = uneix(tipologies, c?.tipologies?.length ? c.tipologies : null);
  }
  if (ambitMembre) {
    organs = intersecciona(organs, ambitMembre.organs?.length ? ambitMembre.organs : null);
    tipologies = intersecciona(tipologies, ambitMembre.tipologies?.length ? ambitMembre.tipologies : null);
    passos.push({ tipus: "AMBIT", efecte: "NEUTRE", text: `Àmbit del membre${descriuAmbit(ambitMembre)}`, ambit: ambitMembre, font: { tipus: "membre", id: m.id } });
  }
  const organsExclosos = Array.from(new Set(denegacions.flatMap((d) => d?.organs ?? [])));
  const tipologiesExcloses = Array.from(new Set(denegacions.flatMap((d) => d?.tipologies ?? [])));
  if ((organs && organs.length === 0) || (tipologies && tipologies.length === 0)) {
    passos.push({ tipus: "AMBIT", efecte: "DENEGA", text: "L'àmbit del membre no coincideix amb el de cap concessió" });
    return { permes: false, ambit: null, passos };
  }
  const restringit = organs !== null || tipologies !== null || organsExclosos.length > 0 || tipologiesExcloses.length > 0;
  const ambit: AmbitEfectiu | null = restringit ? { organs, tipologies, organsExclosos, tipologiesExcloses } : null;

  // Regla PARE
  if (teAccioVeure(def)) {
    const pare = avaluaAccio(entrada, veureDe(def), ctx);
    if (!pare.permes) {
      passos.push({ tipus: "PARE", efecte: "DENEGA", text: `Cal poder veure ${f.label} per fer «${def.label}»` });
      return { permes: false, ambit: null, passos };
    }
  }

  passos.push({ tipus: "RESULTAT", efecte: "PERMET", text: ambit ? "Permesa amb àmbit restringit" : "Permesa" });
  return { permes: true, ambit, passos };
}

/** Explicació d'una acció (per a l'explicador de la UI). */
export function explicaAccio(entrada: EntradaMotor, accio: string, ctx?: ContextPermis): Explicacio {
  const r = avaluaAccio(entrada, accio, ctx);
  const label = ACCIO_PER_CLAU[accio]?.label ?? accio;
  const decisiu = [...r.passos].reverse().find((p) => p.efecte === r.passos[r.passos.length - 1]?.efecte && p.tipus !== "RESULTAT");
  const resum = r.permes
    ? `«${label}»: permesa${r.ambit ? " (amb àmbit)" : ""}${decisiu ? ` — ${decisiu.text}` : ""}`
    : `«${label}»: denegada — ${r.passos[r.passos.length - 1]?.text ?? ""}`;
  return { accio, permes: r.permes, ambit: r.ambit, passos: r.passos, resum };
}

// ─── Permisos efectius complets ──────────────────────────────────────────────

export interface PermisosEfectius {
  mode: ModeAcces;
  entrar: boolean;
  nivells: Record<string, NivellPermis>;
  permeses: Set<string>;
  ambits: Record<string, AmbitEfectiu>;
}

export function potEntrar(entrada: EntradaMotor): boolean {
  if (entrada.master || entrada.clioAdmin) return true;
  const m = entrada.membre;
  return !!m && entrada.espaiActiu && !m.suspes && dinsVigencia(m.validDesde, m.validFins, entrada.ara ?? new Date());
}

export function modeAcces(entrada: EntradaMotor): ModeAcces {
  if (entrada.master) return "MASTER";
  if (entrada.membre && potEntrar({ ...entrada, master: false, clioAdmin: false })) return "MEMBRE";
  if (entrada.clioAdmin) return "CLIO_ADMIN";
  return "CAP";
}

export function calculaEfectius(entrada: EntradaMotor): PermisosEfectius {
  const ara = entrada.ara ?? new Date();
  const e = { ...entrada, ara };
  const permeses = new Set<string>();
  const ambits: Record<string, AmbitEfectiu> = {};
  for (const a of ACCIONS) {
    const r = avaluaAccio(e, a.clau);
    if (r.permes) {
      permeses.add(a.clau);
      if (r.ambit) ambits[a.clau] = r.ambit;
    }
  }
  // Nivell informatiu: el més alt que concedeixen els rols vigents (MASTER: màxim)
  const nivells: Record<string, NivellPermis> = {};
  for (const f of FUNCIONALITATS) {
    let n: NivellPermis = "CAP";
    if (e.master || (e.clioAdmin && FUNCIONALITATS_CLIO_ADMIN.has(f.clau))) n = nivellMaxim(f);
    else if (e.membre && potEntrar({ ...e, clioAdmin: false })) {
      for (const as of e.membre.assignacions) {
        if (!dinsVigencia(as.validDesde, as.validFins, ara)) continue;
        const l = permisosDeRol(as.rol).nivells[f.clau] ?? "CAP";
        if (NIVELL_ORDRE[l] > NIVELL_ORDRE[n]) n = l;
      }
    }
    // Coherència: si no pot fer res de la funcionalitat, CAP
    if (!f.accions.some((a) => permeses.has(a.clau))) n = "CAP";
    nivells[f.clau] = n;
  }
  return { mode: modeAcces(e), entrar: potEntrar(e), nivells, permeses, ambits };
}

/** Comprova una acció contra uns efectius ja calculats (sense context). */
export function potEfectius(ef: Pick<PermisosEfectius, "permeses">, accio: string): boolean {
  return ef.permeses.has(accio);
}

// ─── Compatibilitat amb el catàleg antic ─────────────────────────────────────

/** Clau antiga → [acció per a VIEW, acció per a EDIT | null]. */
export const LEGACY_A_ACCIONS: Record<string, [string, string | null]> = {
  composicio: ["composicio.veure", "composicio.editar"],
  agenda: ["agenda.veure", null],
  plens: ["plens.veure", "plens.anotar"],
  comissions: ["comissions.veure", "comissions.anotar"],
  iniciatives: ["iniciatives.veure", "iniciatives.seguir"],
  tramitacio: ["tramitacio.veure", "tramitacio.editar"],
  govern: ["govern.veure", "govern.editar"],
  preparacio: ["preparacio.veure", "preparacio.editar"],
  cerca: ["cerca.veure", null],
  tauler: ["tauler.veure", "tauler.editar"],
  "tauler.sprints": ["tauler.gestionar_sprints", "tauler.gestionar_sprints"],
  membres: ["membres.veure", "membres.editar"],
  rols: ["rols.editar", "rols.editar"],
  sincronitzacio: ["sincronitzacio.veure", "sincronitzacio.executar"],
  configuracio: ["configuracio.veure", "configuracio.editar"],
  auditoria: ["auditoria.veure", null],
};

/** Tradueix una comprovació antiga (clau, nivell) a l'acció equivalent. */
export function accioDeLegacy(clau: string, min: "NONE" | "VIEW" | "EDIT" = "VIEW"): string | null {
  if (clau in ACCIO_PER_CLAU) return clau;
  const m = LEGACY_A_ACCIONS[clau];
  if (!m) return null;
  if (min === "EDIT") return m[1] ?? m[0];
  return m[0];
}

/** Mapa antic clau → NONE|VIEW|EDIT derivat de les accions permeses. */
export function legacyDesDeEfectius(permeses: Set<string> | string[]): Record<string, "NONE" | "VIEW" | "EDIT"> {
  const s = permeses instanceof Set ? permeses : new Set(permeses);
  const out: Record<string, "NONE" | "VIEW" | "EDIT"> = {};
  for (const [k, [veure, editar]] of Object.entries(LEGACY_A_ACCIONS)) {
    if (k === "rols" || k === "tauler.sprints") out[k] = s.has(veure) ? "EDIT" : "NONE";
    else out[k] = editar && s.has(editar) ? "EDIT" : s.has(veure) ? "VIEW" : "NONE";
  }
  return out;
}

export function efectiusADTO(ef: PermisosEfectius): PermisosEfectiusDTO {
  return {
    mode: ef.mode,
    entrar: ef.entrar,
    nivells: ef.nivells,
    permeses: Array.from(ef.permeses).sort(),
    ambits: ef.ambits,
    legacy: legacyDesDeEfectius(ef.permeses),
  };
}

// ─── Guarda d'escalada ───────────────────────────────────────────────────────

export interface Actor {
  master: boolean;
  clioAdmin: boolean;
  efectius: Pick<PermisosEfectius, "permeses" | "ambits">;
}

function actorTotPoderos(a: Actor): boolean {
  return a.master || a.clioAdmin;
}

/** Accions de la llista que l'actor NO té (o només té amb àmbit restringit, si `senseAmbit`). */
export function accionsQueExcedeixen(actor: Actor, accions: Iterable<string>, ambitAtorgat: Ambit | null = null): string[] {
  if (actorTotPoderos(actor)) return [];
  const out: string[] = [];
  for (const a of Array.from(accions)) {
    if (!actor.efectius.permeses.has(a)) out.push(a);
    else {
      const amb = actor.efectius.ambits[a];
      if (amb && !ambitDinsDe(ambitRellevant(ambitAtorgat, FUNCIONALITAT_PER_CLAU[funcionalitatDe(a)]?.abast ?? []), amb)) out.push(a);
    }
  }
  return out;
}

/** Pot l'actor atorgar (assignar, o deixar en un rol) aquests permisos? */
export function potAtorgarRol(actor: Actor, rol: { sistema: boolean; permisos: unknown }, ambit: Ambit | null = null): boolean {
  if (actorTotPoderos(actor)) return true;
  return accionsQueExcedeixen(actor, accionsDeRol(rol), ambit).length === 0;
}

/** Pot l'actor editar aquest rol? (cal rols.editar, no és de sistema i no el supera) */
export function potEditarRol(actor: Actor, rol: { sistema: boolean; permisos: unknown }): boolean {
  if (rol.sistema) return false;
  if (!actorTotPoderos(actor) && !actor.efectius.permeses.has("rols.editar")) return false;
  return potAtorgarRol(actor, rol);
}

export function potEsborrarRol(actor: Actor, rol: { sistema: boolean; permisos: unknown }): boolean {
  if (rol.sistema) return false;
  if (!actorTotPoderos(actor) && !actor.efectius.permeses.has("rols.esborrar")) return false;
  return potAtorgarRol(actor, rol);
}

/** Pot l'actor concedir aquesta excepció a un membre? (DENEGA: sempre que tingui membres.excepcions) */
export function potAtorgarOverride(actor: Actor, o: { clau: string; efecte: string; nivell?: string | null; ambit?: unknown }): boolean {
  if (actorTotPoderos(actor)) return true;
  if (!actor.efectius.permeses.has("membres.excepcions")) return false;
  if (o.efecte === "DENEGA") return true;
  const ambit = normalitzaAmbit(o.ambit);
  if (o.clau in ACCIO_PER_CLAU) return accionsQueExcedeixen(actor, [o.clau], ambit).length === 0;
  const f = FUNCIONALITAT_PER_CLAU[o.clau];
  if (!f) return false;
  const n = esNivellPermis(o.nivell) ? o.nivell : nivellMaxim(f);
  return accionsQueExcedeixen(actor, f.accions.filter((a) => NIVELL_ORDRE[a.nivellMinim] <= NIVELL_ORDRE[n]).map((a) => a.clau), ambit).length === 0;
}

/**
 * Pot l'actor gestionar aquest membre (editar-lo, suspendre'l, treure'l)? No si
 * el membre té permisos que l'actor no té (evita que es degradi un superior).
 */
export function potGestionarMembre(actor: Actor, accionsMembre: Iterable<string>): boolean {
  if (actorTotPoderos(actor)) return true;
  return accionsQueExcedeixen(actor, accionsMembre).length === 0;
}

// ─── Utilitats per a les rutes ───────────────────────────────────────────────

/**
 * Cert si un objecte (òrgan/tipologia) encaixa amb l'àmbit efectiu d'una acció
 * (per filtrar llistes). `null` = sense restricció.
 */
export function dinsAmbitEfectiu(ambit: AmbitEfectiu | null | undefined, ctx: ContextPermis): boolean {
  if (!ambit) return true;
  const organs = llistaCtx(ctx.organ);
  const tip = llistaCtx(ctx.tipologia);
  if (ambit.organs !== null && !organs.some((o) => ambit.organs!.includes(o))) return false;
  if (ambit.tipologies !== null && !tip.some((t) => ambit.tipologies!.some((p) => t === p || t.startsWith(p)))) return false;
  if (organs.some((o) => ambit.organsExclosos.includes(o))) return false;
  if (tip.some((t) => ambit.tipologiesExcloses.some((p) => t === p || t.startsWith(p)))) return false;
  return true;
}

// ─── Diferències (auditoria) ─────────────────────────────────────────────────

/**
 * Canvis entre dos conjunts de permisos de rol, per a l'auditoria:
 * { "nivell:tauler": "VEURE→EDITAR", "accio:tauler.comentar": "∅→PERMET", "accions": "+tauler.moure,-plens.veure" }.
 */
export function diffPermisosRol(abans: unknown, despres: unknown): Record<string, string> {
  const a = normalitzaPermisosRol(abans);
  const d = normalitzaPermisosRol(despres);
  const out: Record<string, string> = {};
  for (const f of FUNCIONALITATS) {
    if (a.nivells[f.clau] !== d.nivells[f.clau]) out[`nivell:${f.clau}`] = `${a.nivells[f.clau]}→${d.nivells[f.clau]}`;
  }
  const claus = new Set([...Object.keys(a.accions ?? {}), ...Object.keys(d.accions ?? {})]);
  claus.forEach((k) => {
    const x = a.accions?.[k] ?? "∅";
    const y = d.accions?.[k] ?? "∅";
    if (x !== y) out[`accio:${k}`] = `${x}→${y}`;
  });
  const sa = new Set(accionsDeRol({ sistema: false, permisos: a }));
  const sd = new Set(accionsDeRol({ sistema: false, permisos: d }));
  const guanyades = Array.from(sd).filter((x) => !sa.has(x));
  const perdudes = Array.from(sa).filter((x) => !sd.has(x));
  if (guanyades.length || perdudes.length) out.accions = [...guanyades.map((x) => `+${x}`), ...perdudes.map((x) => `-${x}`)].join(",").slice(0, 2000);
  return out;
}

/** Abans → després de camps simples (per a l'auditoria de membres i overrides). */
export function diffCamps(abans: Record<string, unknown>, despres: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  const fmt = (v: unknown) => (v === null || v === undefined || v === "" ? "∅" : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "object" ? JSON.stringify(v) : String(v));
  for (const k of Object.keys(despres)) {
    if (despres[k] === undefined) continue;
    const x = fmt(abans[k]);
    const y = fmt(despres[k]);
    if (x !== y) out[k] = `${x}→${y}`.slice(0, 500);
  }
  return out;
}
