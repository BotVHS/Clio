/**
 * Atles (client) — estat compartible a la URL (capa, nivell, filtres, selecció) i
 * predicat de filtre comú al mapa i a la taula. Mòdul PUR (testejat).
 *
 *   /atles?capa=estat&nivell=municipi&veg=07&com=24&estat=AGRUPACIO&prio=1&cap=0
 *         &organ=2&alertes=1&pob=1000-5000&sel=M08298&vegueries=1&bcn=barris&iso=t2
 */

import type { AtlesFilaTaula, AtlesMapaFila } from "@/lib/atles-contracte";
import { capaValida, type CapaId } from "./capes";
import { TRAMS_POBLACIO, type GeoMunicipi } from "./geometria";

export type NivellMapa = "municipi" | "comarca" | "vegueria";
export type VistaBcn = "districtes" | "barris";

export interface FiltresAtles {
  /** Codi de vegueria ("07") */
  veg: string | null;
  /** Codi de comarca oficial ("24") */
  com: string | null;
  /** Clau d'estat d'implantació */
  estat: string | null;
  /** Prioritat: "1" alta · "2" mitjana · "3" baixa · "0" sense */
  prio: string | null;
  /** Cap de llista: "0" sense · "1" designat · "2" confirmat · "si" qualsevol */
  cap: string | null;
  /** Òrgan: "0".."4" (vegeu AtlesMapaFila[8]) o "si" (amb comitè) */
  organ: string | null;
  /** Només amb alertes obertes */
  alertes: boolean;
  /** Tram de població (TRAMS_POBLACIO[].id) */
  pob: string | null;
}

export interface EstatUrlAtles {
  capa: CapaId;
  nivell: NivellMapa;
  filtres: FiltresAtles;
  sel: string | null;
  vegueries: boolean;
  bcn: VistaBcn | null;
  /** Classe de la llegenda aïllada (id de classe de la capa activa) */
  iso: string | null;
}

export const FILTRES_BUITS: FiltresAtles = { veg: null, com: null, estat: null, prio: null, cap: null, organ: null, alertes: false, pob: null };

const net = (v: string | null, re: RegExp) => (v && re.test(v) ? v : null);

export function llegeixEstatUrl(sp: URLSearchParams | { get(k: string): string | null }): EstatUrlAtles {
  const nivell = sp.get("nivell");
  const bcn = sp.get("bcn");
  return {
    capa: capaValida(sp.get("capa")),
    nivell: nivell === "comarca" || nivell === "vegueria" ? nivell : "municipi",
    filtres: {
      veg: net(sp.get("veg"), /^\d{2}$/),
      com: net(sp.get("com"), /^\d{2}$/),
      estat: net(sp.get("estat"), /^[A-Z0-9_]{1,40}$/),
      prio: net(sp.get("prio"), /^[0-3]$/),
      cap: net(sp.get("cap"), /^([0-2]|si)$/),
      organ: net(sp.get("organ"), /^([0-4]|si)$/),
      alertes: sp.get("alertes") === "1",
      pob: TRAMS_POBLACIO.some((t) => t.id === sp.get("pob")) ? sp.get("pob") : null,
    },
    sel: net(sp.get("sel"), /^(M\d{5}(-[DB]\d{2})?|D\d{2}|DBCN|V\d{2})$/),
    vegueries: sp.get("vegueries") === "1",
    bcn: bcn === "districtes" || bcn === "barris" ? bcn : null,
    iso: net(sp.get("iso"), /^[A-Za-z0-9_]{1,40}$/),
  };
}

/** Paràmetres de URL (només els que no són per defecte, en ordre estable). */
export function escriuEstatUrl(e: EstatUrlAtles): URLSearchParams {
  const sp = new URLSearchParams();
  if (e.capa !== "base") sp.set("capa", e.capa);
  if (e.nivell !== "municipi") sp.set("nivell", e.nivell);
  const f = e.filtres;
  if (f.veg) sp.set("veg", f.veg);
  if (f.com) sp.set("com", f.com);
  if (f.estat) sp.set("estat", f.estat);
  if (f.prio) sp.set("prio", f.prio);
  if (f.cap) sp.set("cap", f.cap);
  if (f.organ) sp.set("organ", f.organ);
  if (f.alertes) sp.set("alertes", "1");
  if (f.pob) sp.set("pob", f.pob);
  if (e.iso) sp.set("iso", e.iso);
  if (e.vegueries) sp.set("vegueries", "1");
  if (e.bcn) sp.set("bcn", e.bcn);
  if (e.sel) sp.set("sel", e.sel);
  return sp;
}

export function nombreFiltresActius(f: FiltresAtles): number {
  return [f.veg, f.com, f.estat, f.prio, f.cap, f.organ, f.pob].filter(Boolean).length + (f.alertes ? 1 : 0);
}

/** Cert si algun filtre depèn de dades de l'API (no només de la geometria). */
export function filtresDeDades(f: FiltresAtles): boolean {
  return !!(f.estat || f.prio || f.cap || f.organ || f.alertes);
}

/** Unitat normalitzada sobre la qual s'avaluen els filtres (mapa i taula). */
export interface UnitatFiltrable {
  vegueria: string | null;
  comarca: string | null;
  pob: number | null;
  /** null = sense dades de l'API */
  estatClau: string | null;
  prioritat: number | null;
  cap: number | null;
  organ: number | null;
  alertes: number | null;
}

export function passaFiltres(u: UnitatFiltrable, f: FiltresAtles): boolean {
  if (f.veg && u.vegueria !== f.veg) return false;
  if (f.com && u.comarca !== f.com) return false;
  if (f.pob) {
    const t = TRAMS_POBLACIO.find((x) => x.id === f.pob);
    if (t && (u.pob === null || u.pob < t.min || u.pob > t.max)) return false;
  }
  if (f.estat && u.estatClau !== f.estat) return false;
  if (f.prio && u.prioritat !== Number(f.prio)) return false;
  if (f.cap) {
    if (u.cap === null) return false;
    if (f.cap === "si" ? u.cap === 0 : u.cap !== Number(f.cap)) return false;
  }
  if (f.organ) {
    if (u.organ === null) return false;
    if (f.organ === "si" ? u.organ === 0 : u.organ !== Number(f.organ)) return false;
  }
  if (f.alertes && !(u.alertes && u.alertes > 0)) return false;
  return true;
}

/** Unitat d'un municipi (o barri) del mapa: geometria + fila de l'API (si n'hi ha). */
export function unitatDeMapa(
  m: Pick<GeoMunicipi, "vegueria" | "comarca" | "pob"> | null,
  fila: AtlesMapaFila | undefined,
  estatsClaus: ReadonlyArray<string>
): UnitatFiltrable {
  return {
    vegueria: m?.vegueria ?? null,
    comarca: m?.comarca ?? null,
    pob: m?.pob ?? null,
    estatClau: fila && fila[1] >= 0 ? estatsClaus[fila[1]] ?? null : null,
    prioritat: fila ? fila[3] : null,
    cap: fila ? fila[4] : null,
    organ: fila ? fila[8] : null,
    alertes: fila ? fila[14] : null,
  };
}

const PRIO: Record<string, number> = { ALTA: 1, MITJANA: 2, BAIXA: 3 };

export function unitatDeTaula(f: AtlesFilaTaula): UnitatFiltrable {
  return {
    vegueria: f.vegueriaCodi,
    comarca: f.comarcaCodi,
    pob: f.poblacio,
    estatClau: f.estat?.clau ?? null,
    prioritat: f.prioritat ? PRIO[f.prioritat] : 0,
    cap: f.capConfirmat ? 2 : f.capDeLlista ? 1 : 0,
    organ: f.organ ? f.organ.salut : 0,
    alertes: f.alertes,
  };
}
