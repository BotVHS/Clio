/**
 * Altaveu v3 — REGISTRES DE L'EDITOR (vegeu ./tipus.ts). Aquest fitxer NO
 * s'edita per afegir-hi res: cada paquet ho declara a ./paquets/p<N>.ts.
 */

import { ordreBase } from "./base/panells";
import { PAQUET_EDITOR_BASE } from "./paquets/base";
import { PAQUET_EDITOR_P1 } from "./paquets/p1";
import { PAQUET_EDITOR_P2 } from "./paquets/p2";
import { PAQUET_EDITOR_P3 } from "./paquets/p3";
import { PAQUET_EDITOR_P4 } from "./paquets/p4";
import { PAQUET_EDITOR_P5 } from "./paquets/p5";
import { PAQUET_EDITOR_P6 } from "./paquets/p6";
import { PAQUET_EDITOR_P7 } from "./paquets/p7";
import { PAQUET_EDITOR_P8 } from "./paquets/p8";
import type { AccioMenuClip, CapaVisor, DialegReg, EinaTimeline, FilaTimeline, OrdreReg, PaquetEditor, PanellInspector, PestanyaEsquerra, SeleccioInspector } from "./tipus";

export type * from "./tipus";

const PAQUETS: PaquetEditor[] = [PAQUET_EDITOR_BASE, PAQUET_EDITOR_P1, PAQUET_EDITOR_P2, PAQUET_EDITOR_P3, PAQUET_EDITOR_P4, PAQUET_EDITOR_P5, PAQUET_EDITOR_P6, PAQUET_EDITOR_P7, PAQUET_EDITOR_P8];

function uneix<T extends { id: string }>(clau: keyof PaquetEditor): T[] {
  const m = new Map<string, T>();
  for (const p of PAQUETS) for (const x of (p[clau] as T[] | undefined) ?? []) m.set(x.id, x);
  return Array.from(m.values());
}

const BASE_PANELLS = new Set((PAQUET_EDITOR_BASE.panells ?? []).map((p) => p.id));

export const PANELLS: readonly PanellInspector[] = uneix<PanellInspector>("panells");
export const PESTANYES_ESQUERRA: readonly PestanyaEsquerra[] = uneix<PestanyaEsquerra>("pestanyes").sort((a, b) => a.ordre - b.ordre);
export const ORDRES: readonly OrdreReg[] = uneix<OrdreReg>("ordres");
export const EINES_TIMELINE: readonly EinaTimeline[] = uneix<EinaTimeline>("eines").sort((a, b) => a.ordre - b.ordre);
export const FILES_TIMELINE: readonly FilaTimeline[] = uneix<FilaTimeline>("files").sort((a, b) => a.ordre - b.ordre);
export const MENU_CLIP: readonly AccioMenuClip[] = uneix<AccioMenuClip>("menuClip").sort((a, b) => a.ordre - b.ordre);
export const CAPES_VISOR: readonly CapaVisor[] = uneix<CapaVisor>("visor").sort((a, b) => a.ordre - b.ordre);
export const DIALEGS: readonly DialegReg[] = uneix<DialegReg>("dialegs");

/** Panells disponibles per a una selecció, en ordre (els base conserven l'ordre v2 segons el tipus de clip) */
export function panellsPer(s: SeleccioInspector): PanellInspector[] {
  const out: Array<{ p: PanellInspector; o: number }> = [];
  for (const p of PANELLS) {
    if (!p.disponible(s)) continue;
    const o = BASE_PANELLS.has(p.id) ? ordreBase(p.id, s) : p.ordre;
    if (o != null) out.push({ p, o });
  }
  return out.sort((a, b) => a.o - b.o).map((x) => x.p);
}

export function eina(id: string): EinaTimeline | undefined {
  return EINES_TIMELINE.find((x) => x.id === id);
}

// ─── Dreceres ─────────────────────────────────────────────────────────────────

/** Combinació canònica d'un esdeveniment: «mod+alt+shift+tecla» (tecla en minúscula) */
export function comboDe(ev: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">, ambShift = true): string {
  const k = ev.key.toLowerCase();
  return `${ev.ctrlKey || ev.metaKey ? "mod+" : ""}${ev.altKey ? "alt+" : ""}${ambShift && ev.shiftKey ? "shift+" : ""}${k}`;
}

/** Normalitza una drecera escrita a mà ("Ctrl+Shift+K" → "mod+shift+k") */
export function normalitzaDrecera(d: string): string {
  const parts = d.toLowerCase().split("+");
  const crua = parts.pop() ?? "";
  const tecla = crua.trim() === "" && crua.length ? " " : crua.trim();
  for (let i = 0; i < parts.length; i++) parts[i] = parts[i].trim();
  const mods = new Set(parts.map((x) => (x === "ctrl" || x === "cmd" || x === "meta" ? "mod" : x)));
  return `${mods.has("mod") ? "mod+" : ""}${mods.has("alt") ? "alt+" : ""}${mods.has("shift") ? "shift+" : ""}${tecla === "espai" || tecla === "space" ? " " : tecla}`;
}

/**
 * Taula drecera → ordre. `personalitzades` (F4: preferències de l'usuari)
 * substitueix les dreceres per defecte d'una ordre (llista buida = sense drecera).
 */
export function taulaDreceres(personalitzades: Record<string, string[]> = {}): Map<string, OrdreReg> {
  const m = new Map<string, OrdreReg>();
  for (const o of ORDRES) {
    const ds = personalitzades[o.id] ?? (o.drecera == null ? [] : Array.isArray(o.drecera) ? o.drecera : [o.drecera]);
    for (const d of ds) m.set(normalitzaDrecera(d), o);
  }
  return m;
}

/** Text d'ajuda d'una drecera */
export function textDrecera(d: string): string {
  const noms: Record<string, string> = { mod: "Ctrl", alt: "Alt", shift: "Maj", " ": "Espai", arrowleft: "←", arrowright: "→", arrowup: "↑", arrowdown: "↓", delete: "Supr", backspace: "Retrocés", escape: "Esc", home: "Inici", end: "Fi" };
  const n = normalitzaDrecera(d);
  const parts = n === " " ? [" "] : n.split("+");
  return parts.map((p) => noms[p] ?? p.toUpperCase()).join("+");
}
