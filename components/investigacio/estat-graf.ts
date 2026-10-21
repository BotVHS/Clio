"use client";

/**
 * Estat visual del graf (ressaltat, camí, zoom) en un magatzem extern: cada node i
 * cada vincle s'hi subscriu amb un selector i només es torna a dibuixar quan el seu
 * estat canvia. Amb 2.000 nodes, passar-los tots per `data` de React Flow faria
 * que cada passada del ratolí re-renderitzés tot el graf.
 */

import { useSyncExternalStore } from "react";

export interface EstatVisual {
  /** Node sota el ratolí o seleccionat: ell i els seus veïns queden ressaltats */
  focus: string | null;
  veinsFocus: Set<string>;
  /** Camí ressaltat (nodes i vincles) */
  camiNodes: Set<string>;
  camiArestes: Set<string>;
  /** Nodes que coincideixen amb la cerca o amb un panell (duplicats, senyals...) */
  destacats: Set<string>;
  /** Nodes atenuats pels filtres */
  atenuats: Set<string>;
  zoom: number;
  seleccionat: string | null;
}

let estat: EstatVisual = {
  focus: null, veinsFocus: new Set(), camiNodes: new Set(), camiArestes: new Set(), destacats: new Set(), atenuats: new Set(), zoom: 1, seleccionat: null,
};
const subs = new Set<() => void>();

export function setEstat(p: Partial<EstatVisual>) {
  estat = { ...estat, ...p };
  for (const s of subs) s();
}

export function getEstat() {
  return estat;
}

function subscriu(fn: () => void) {
  subs.add(fn);
  return () => subs.delete(fn);
}

export function useEstat<T>(sel: (e: EstatVisual) => T): T {
  return useSyncExternalStore(subscriu, () => sel(estat), () => sel(estat));
}

/** Estat d'un node: «focus» | «vei» | «cami» | «atenuat» | «normal» */
export function useEstatNode(id: string) {
  return useEstat((e) => {
    const destacat = e.destacats.has(id);
    const sel = e.seleccionat === id;
    let mode: "focus" | "vei" | "cami" | "atenuat" | "normal" = "normal";
    if (e.camiNodes.size) mode = e.camiNodes.has(id) ? "cami" : "atenuat";
    else if (e.focus) mode = e.focus === id ? "focus" : e.veinsFocus.has(id) ? "vei" : "atenuat";
    else if (e.atenuats.has(id) || (e.destacats.size && !destacat)) mode = "atenuat";
    // La visibilitat de l'etiqueta depèn del zoom; es quantifica perquè no re-renderitzi a cada pas
    const nivellZoom = e.zoom < 0.45 ? 0 : e.zoom < 0.9 ? 1 : 2;
    return `${mode}|${destacat ? 1 : 0}|${sel ? 1 : 0}|${nivellZoom}`;
  });
}

export function useEstatAresta(id: string, source: string, target: string) {
  return useEstat((e) => {
    let mode: "focus" | "cami" | "atenuat" | "normal" = "normal";
    if (e.camiArestes.size) mode = e.camiArestes.has(id) ? "cami" : "atenuat";
    else if (e.focus) mode = e.focus === source || e.focus === target ? "focus" : "atenuat";
    else if (e.atenuats.has(source) || e.atenuats.has(target)) mode = "atenuat";
    else if (e.destacats.size && !(e.destacats.has(source) && e.destacats.has(target))) mode = "atenuat";
    const etiquetes = e.zoom >= 1.1 || mode === "focus" || mode === "cami";
    return `${mode}|${etiquetes ? 1 : 0}`;
  });
}
