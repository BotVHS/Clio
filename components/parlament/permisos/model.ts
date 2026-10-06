/**
 * Adaptadors entre el contracte de permisos (lib/parlament-permisos-contracte.ts)
 * i els models de vista genèrics de la UI (matriu, mapa de calor, cadena de
 * raons...). Sense React: només funcions pures.
 */

import {
  ACCIO_PER_CLAU,
  FUNCIONALITAT_PER_CLAU,
  NIVELLS,
  NIVELL_INFO,
  NIVELL_ORDRE,
  type Ambit,
  type AreaDef,
  type CatalegResponse,
  type ColorRol,
  type EfecteExcepcio,
  type EfectePas,
  type MembreDTO,
  type NivellPermis,
  type PasExplicacio,
  type PermisosEfectiusDTO,
  type PermisosRolV2,
  type TipusPas,
} from "@/lib/parlament-permisos-contracte";
import type { ActionOverride, MatrixArea } from "./PermissionMatrix";
import type { LevelOption, MemberStatus, ReasonStep } from "./primitives";
import { diesFins } from "./format";

// ─── Nivells ─────────────────────────────────────────────────────────────────

export const LEVEL_OPTIONS: LevelOption<NivellPermis>[] = NIVELLS.map((n) => ({
  key: n,
  label: NIVELL_INFO[n].label,
  rank: NIVELL_ORDRE[n],
  hint: NIVELL_INFO[n].descripcio,
}));

export const rangNivell = (n: NivellPermis | undefined | null) => (n ? NIVELL_ORDRE[n] : 0);

// ─── Colors de rol ───────────────────────────────────────────────────────────

export const COLOR_HEX: Record<ColorRol, string> = {
  slate: "#64748b",
  blue: "#2563eb",
  indigo: "#4f46e5",
  violet: "#7c3aed",
  emerald: "#059669",
  teal: "#0d9488",
  amber: "#d97706",
  orange: "#ea580c",
  rose: "#e11d48",
  cyan: "#0891b2",
};

export const COLOR_LABEL: Record<ColorRol, string> = {
  slate: "Pissarra",
  blue: "Blau",
  indigo: "Anyil",
  violet: "Violeta",
  emerald: "Maragda",
  teal: "Verd blavós",
  amber: "Ambre",
  orange: "Taronja",
  rose: "Rosa",
  cyan: "Cian",
};

export const colorHex = (c: ColorRol | null | undefined) => (c ? COLOR_HEX[c] : "#94a3b8");

// ─── Catàleg → matriu ────────────────────────────────────────────────────────

export function areesMatriu(cataleg: AreaDef[]): MatrixArea<NivellPermis>[] {
  return cataleg.map((a) => ({
    key: a.clau,
    label: a.label,
    description: a.descripcio,
    features: a.funcionalitats.map((f) => ({
      key: f.clau,
      label: f.label,
      description: f.descripcio,
      levels: f.nivells,
      properament: f.properament,
      actions: f.accions.map((x) => ({ key: x.clau, label: x.label, description: x.descripcio, level: x.nivellMinim })),
    })),
  }));
}

/** Nivells complets (CAP per defecte) d'uns permisos de rol. */
export function nivellsComplets(cataleg: AreaDef[], p: PermisosRolV2 | undefined): Record<string, NivellPermis> {
  const out: Record<string, NivellPermis> = {};
  for (const a of cataleg) for (const f of a.funcionalitats) out[f.clau] = p?.nivells?.[f.clau] ?? "CAP";
  return out;
}

export const aOverride = (e: EfecteExcepcio): ActionOverride => (e === "PERMET" ? "allow" : "deny");
export const deOverride = (o: ActionOverride): EfecteExcepcio => (o === "allow" ? "PERMET" : "DENEGA");

export function overridesVista(acc: Record<string, EfecteExcepcio> | undefined): Record<string, ActionOverride> {
  const out: Record<string, ActionOverride> = {};
  for (const [k, v] of Object.entries(acc ?? {})) out[k] = aOverride(v);
  return out;
}

export function overridesContracte(acc: Record<string, ActionOverride>): Record<string, EfecteExcepcio> {
  const out: Record<string, EfecteExcepcio> = {};
  for (const [k, v] of Object.entries(acc)) out[k] = deOverride(v);
  return out;
}

export interface CanviPermis {
  clau: string;
  label: string;
  area: string;
  abans: string;
  despres: string;
  tipus: "afegit" | "tret" | "canviat";
}

/** Llista llegible de canvis (per al diàleg de revisió abans de desar). */
export function llistaCanvis(
  cataleg: AreaDef[],
  base: Record<string, NivellPermis>,
  next: Record<string, NivellPermis>,
  baseOv: Record<string, ActionOverride>,
  nextOv: Record<string, ActionOverride>
): CanviPermis[] {
  const out: CanviPermis[] = [];
  for (const a of cataleg) {
    for (const f of a.funcionalitats) {
      const x = base[f.clau] ?? "CAP";
      const y = next[f.clau] ?? "CAP";
      if (x !== y) {
        out.push({
          clau: f.clau,
          label: f.label,
          area: a.label,
          abans: NIVELL_INFO[x].label,
          despres: NIVELL_INFO[y].label,
          tipus: x === "CAP" ? "afegit" : y === "CAP" ? "tret" : NIVELL_ORDRE[y] > NIVELL_ORDRE[x] ? "afegit" : "tret",
        });
      }
      for (const acc of f.accions) {
        const p = baseOv[acc.clau];
        const q = nextOv[acc.clau];
        if (p === q) continue;
        const lbl = (o?: ActionOverride) => (o === "allow" ? "Permesa" : o === "deny" ? "Denegada" : "Heretada");
        out.push({
          clau: acc.clau,
          label: `${f.label} › ${acc.label}`,
          area: a.label,
          abans: lbl(p),
          despres: lbl(q),
          tipus: q === "allow" ? "afegit" : q === "deny" ? "tret" : "canviat",
        });
      }
    }
  }
  return out;
}

// ─── Àmbits ──────────────────────────────────────────────────────────────────

export type OrganOpt = CatalegResponse["organs"][number];
export type TipologiaOpt = CatalegResponse["tipologies"][number];

export interface AmbitLabels {
  organ: (codi: string) => string;
  tipologia: (codi: string) => string;
}

export function ambitLabels(cat: Pick<CatalegResponse, "organs" | "tipologies"> | null): AmbitLabels {
  const o = new Map((cat?.organs ?? []).map((x) => [x.codi, x.sigla || x.nom]));
  const t = new Map((cat?.tipologies ?? []).map((x) => [x.codi, x.nom ? `${x.codi} · ${x.nom}` : x.codi]));
  return { organ: (c) => o.get(c) ?? c, tipologia: (c) => t.get(c) ?? c };
}

/** Xips d'un àmbit: [{ kind: "Òrgan", label }...]. Buit = sense restricció. */
export function xipsAmbit(a: Ambit | null | undefined, l: AmbitLabels): Array<{ kind: string; label: string; key: string }> {
  if (!a) return [];
  return [
    ...(a.organs ?? []).map((c) => ({ kind: "Òrgan", label: l.organ(c), key: `o:${c}` })),
    ...(a.tipologies ?? []).map((c) => ({ kind: "Tipus", label: l.tipologia(c), key: `t:${c}` })),
  ];
}

export function ambitBuit(a: Ambit | null | undefined) {
  return !a || ((a.organs?.length ?? 0) === 0 && (a.tipologies?.length ?? 0) === 0);
}

// ─── Membres ─────────────────────────────────────────────────────────────────

export function estatMembre(m: Pick<MembreDTO, "suspes" | "validDesde" | "validFins" | "actiu">): MemberStatus {
  if (m.suspes) return "suspes";
  if (m.validFins && diesFins(m.validFins) < 0) return "caducat";
  if (m.validDesde && diesFins(m.validDesde) > 0) return "pendent";
  return "actiu";
}

/** Data de caducitat més propera (membre o algun rol assignat vigent). */
export function properaCaducitat(m: MembreDTO): string | null {
  const dates = [m.validFins, ...m.rols.filter((r) => r.vigent).map((r) => r.validFins)].filter((d): d is string => !!d);
  if (dates.length === 0) return null;
  return dates.sort()[0];
}

export const nomMembre = (m: Pick<MembreDTO, "user">) => m.user.nom || m.user.email || "Sense nom";

// ─── Explicador ──────────────────────────────────────────────────────────────

const PAS_SOURCE: Record<TipusPas, string> = {
  MASTER: "Clio",
  CLIO_ADMIN: "Clio",
  ESPAI_INACTIU: "Espai",
  NO_MEMBRE: "Accés",
  SUSPES: "Estat",
  FORA_DE_VIGENCIA: "Vigència",
  ROL: "Rol",
  ROL_EXCEPCIO: "Excepció del rol",
  OVERRIDE: "Excepció personal",
  AMBIT: "Àmbit",
  PARE: "Dependència",
  RESULTAT: "Resultat",
};

const EFECTE_TONE: Record<EfectePas, ReasonStep["tone"]> = { PERMET: "allow", DENEGA: "deny", NEUTRE: "neutral", IGNORAT: "skip" };

/** Passos del contracte → cadena de raons. El pas decisiu és el darrer amb efecte del mateix signe que el resultat (abans de RESULTAT). */
export function passosARaons(passos: PasExplicacio[], permes: boolean, l: AmbitLabels): ReasonStep[] {
  const efecteFinal: EfectePas = permes ? "PERMET" : "DENEGA";
  let decisiu = -1;
  passos.forEach((p, i) => {
    if (p.tipus !== "RESULTAT" && p.efecte === efecteFinal) decisiu = i;
  });
  // Les denegacions guanyen: si està denegat, el primer DENEGA és el decisiu
  if (!permes) {
    const primer = passos.findIndex((p) => p.tipus !== "RESULTAT" && p.efecte === "DENEGA");
    if (primer >= 0) decisiu = primer;
  }
  return passos.map((p, i) => {
    const xips = xipsAmbit(p.ambit, l);
    const det: string[] = [];
    if (p.font?.nom) det.push(`${p.font.tipus === "rol" ? "Rol" : p.font.tipus === "override" ? "Excepció" : p.font.tipus === "membre" ? "Membre" : "Usuari"}: ${p.font.nom}`);
    if (p.nivell) det.push(`Nivell: ${NIVELL_INFO[p.nivell].label}`);
    if (xips.length) det.push(`Àmbit: ${xips.map((x) => x.label).join(", ")}`);
    return {
      id: `${i}-${p.tipus}`,
      tone: p.tipus === "RESULTAT" ? (permes ? "allow" : "deny") : EFECTE_TONE[p.efecte],
      title: p.text,
      detail: det.length ? det.join(" · ") : undefined,
      source: PAS_SOURCE[p.tipus],
      decisive: i === decisiu,
    };
  });
}

// ─── Permisos efectius ───────────────────────────────────────────────────────

/** Nivell visible d'una funcionalitat a partir de les accions permeses (per al mapa de calor). */
export function nivellDesDAccions(funcionalitat: string, permeses: Set<string>): NivellPermis {
  const f = FUNCIONALITAT_PER_CLAU[funcionalitat];
  if (!f) return "CAP";
  let best: NivellPermis = "CAP";
  for (const a of f.accions) if (permeses.has(a.clau) && NIVELL_ORDRE[a.nivellMinim] > NIVELL_ORDRE[best]) best = a.nivellMinim;
  return best;
}

/** La funcionalitat té accions permeses que no arriben pel nivell (excepcions) o denegades malgrat el nivell. */
export function marcaExcepcio(funcionalitat: string, ef: PermisosEfectiusDTO): "grant" | "deny" | null {
  const f = FUNCIONALITAT_PER_CLAU[funcionalitat];
  if (!f) return null;
  const nivell = ef.nivells[funcionalitat] ?? "CAP";
  const permeses = new Set(ef.permeses);
  let grant = false;
  let deny = false;
  for (const a of f.accions) {
    const perNivell = NIVELL_ORDRE[nivell] >= NIVELL_ORDRE[a.nivellMinim];
    if (permeses.has(a.clau) && !perNivell) grant = true;
    if (!permeses.has(a.clau) && perNivell) deny = true;
  }
  return deny ? "deny" : grant ? "grant" : null;
}

export const labelAccio = (clau: string) => {
  const a = ACCIO_PER_CLAU[clau];
  const f = FUNCIONALITAT_PER_CLAU[clau.split(".")[0]];
  return a ? `${f?.label ?? ""} › ${a.label}` : clau;
};
