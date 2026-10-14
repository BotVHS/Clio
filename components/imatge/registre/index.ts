/**
 * Altaveu Imatge — REGISTRES DE L'EDITOR (vegeu ./tipus.ts). Aquest fitxer NO
 * s'edita: cada tasca declara les seves entrades a ./paquets/f<N>/t<MM>.tsx.
 */

import { PAQUET_EDITOR_BASE } from "./paquets/base";
import { PAQUETS_F1 } from "./paquets/f1";
import { PAQUETS_F2 } from "./paquets/f2";
import { PAQUETS_F3 } from "./paquets/f3";
import { PAQUETS_F4 } from "./paquets/f4";
import { PAQUETS_F5 } from "./paquets/f5";
import type { CapaVisorImatge, DialegImatge, EinaImatge, EspaiTreballImatge, OrdreImatge, PanellImatge, PaquetEditorImatge } from "./tipus";

export type * from "./tipus";

const PAQUETS: readonly PaquetEditorImatge[] = [PAQUET_EDITOR_BASE, ...PAQUETS_F1, ...PAQUETS_F2, ...PAQUETS_F3, ...PAQUETS_F4, ...PAQUETS_F5];

function uneix<T extends { id: string }>(clau: keyof PaquetEditorImatge): T[] {
  const m = new Map<string, T>();
  for (const p of PAQUETS) for (const x of (p[clau] as T[] | undefined) ?? []) m.set(x.id, x);
  return Array.from(m.values());
}

export const EINES: readonly EinaImatge[] = uneix<EinaImatge>("eines").sort((a, b) => a.ordre - b.ordre);
export const PANELLS: readonly PanellImatge[] = uneix<PanellImatge>("panells").sort((a, b) => a.ordre - b.ordre);
export const CAPES_VISOR: readonly CapaVisorImatge[] = uneix<CapaVisorImatge>("visor").sort((a, b) => a.ordre - b.ordre);
export const DIALEGS: readonly DialegImatge[] = uneix<DialegImatge>("dialegs");
export const ESPAIS_TREBALL: readonly EspaiTreballImatge[] = uneix<EspaiTreballImatge>("espais");

/** Ordres registrades + una ordre `eina.<id>` per a cada eina amb tecla (seleccionar l'eina) */
export const ORDRES: readonly OrdreImatge[] = (() => {
  const reg = uneix<OrdreImatge>("ordres");
  const ids = new Set(reg.map((o) => o.id));
  const perEina: OrdreImatge[] = EINES.filter((e) => e.tecla && !ids.has(`eina.${e.id}`)).map((e) => ({
    id: `eina.${e.id}`,
    nom: `Eina: ${e.nom}`,
    drecera: e.tecla!.toLowerCase(),
    executa: (api) => api.setEina(e.id),
  }));
  return [...reg, ...perEina];
})();

export function eina(id: string): EinaImatge | undefined {
  return EINES.find((e) => e.id === id);
}
export function ordre(id: string): OrdreImatge | undefined {
  return ORDRES.find((o) => o.id === id);
}
export function dialeg(id: string): DialegImatge | undefined {
  return DIALEGS.find((d) => d.id === id);
}

// ─── Dreceres (format «mod+alt+shift+tecla»; mod = Ctrl/Cmd) ──────────────────

export function comboDe(ev: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): string {
  return `${ev.ctrlKey || ev.metaKey ? "mod+" : ""}${ev.altKey ? "alt+" : ""}${ev.shiftKey ? "shift+" : ""}${ev.key.toLowerCase()}`;
}

export function normalitzaDrecera(d: string): string {
  const parts = d.toLowerCase().split("+");
  const crua = parts.pop() ?? "";
  const tecla = crua.trim() === "" && crua.length ? " " : crua.trim();
  const mods = new Set(parts.map((x) => x.trim()).map((x) => (x === "ctrl" || x === "cmd" || x === "meta" ? "mod" : x)));
  return `${mods.has("mod") ? "mod+" : ""}${mods.has("alt") ? "alt+" : ""}${mods.has("shift") ? "shift+" : ""}${tecla === "espai" || tecla === "space" ? " " : tecla}`;
}

/** Taula drecera → ordre. `personalitzades` (F1.19, preferències) substitueix les d'una ordre (llista buida = cap). */
export function taulaDreceres(personalitzades: Record<string, string[]> = {}): Map<string, OrdreImatge> {
  const m = new Map<string, OrdreImatge>();
  for (const o of ORDRES) {
    const ds = personalitzades[o.id] ?? (o.drecera == null ? [] : Array.isArray(o.drecera) ? o.drecera : [o.drecera]);
    for (const d of ds) m.set(normalitzaDrecera(d), o);
  }
  return m;
}

export function textDrecera(d: string): string {
  const noms: Record<string, string> = { mod: "Ctrl", alt: "Alt", shift: "Maj", " ": "Espai", arrowleft: "←", arrowright: "→", arrowup: "↑", arrowdown: "↓", delete: "Supr", backspace: "Retrocés", escape: "Esc" };
  const n = normalitzaDrecera(d);
  return (n === " " ? [" "] : n.split("+")).map((p) => noms[p] ?? p.toUpperCase()).join("+");
}
