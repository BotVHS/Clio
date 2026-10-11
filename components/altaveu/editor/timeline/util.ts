/**
 * Utilitats pures de la línia de temps: etiquetes de pista (V1, A1, T1),
 * noms de clip, noms de propietats animables i passos del regle.
 */

import type { RecursDetall } from "@/lib/altaveu/api";
import { defEfecte } from "@/lib/altaveu/cataleg";
import type { Clip, Edicio, Pista } from "@/lib/altaveu/edicio";

export const AMPLE_CAPCALERA = 120;
export const ALT_REGLE = 20;

export function etiquetesPistes(e: Edicio): Map<string, string> {
  const out = new Map<string, string>();
  let v = 0;
  let a = 0;
  let g = 0;
  for (const p of e.pistes) {
    if (p.tipus === "video") out.set(p.id, `V${++v}`);
    else if (p.tipus === "audio") out.set(p.id, `A${++a}`);
    else out.set(p.id, `T${++g}`);
  }
  return out;
}

export function alcadaPista(p: Pista, mobil = false): number {
  if (p.tipus === "video") return p.principal ? (mobil ? 48 : 52) : 40;
  if (p.tipus === "audio") return 40;
  return 28;
}

export function nomClip(c: Clip, recursos: Map<string, RecursDetall>): string {
  if (c.tipus === "text") return c.text.replace(/\n/g, " ") || "Text";
  if (c.tipus === "retol") return c.nom || "Rètol";
  if (c.tipus === "adhesiu") return c.emoji ?? "Adhesiu";
  if (c.tipus === "color") return c.nom ?? "Color";
  if (c.nom) return c.nom;
  if ("recursId" in c && c.recursId) return recursos.get(c.recursId)?.nom ?? "Mitjà";
  if (c.ranura) return c.ranura;
  return c.tipus === "fotograma" ? "Fotograma" : "Clip";
}

/** Nom llegible d'una propietat animable */
export function nomPropietat(prop: string, c?: Clip): string {
  const fixos: Record<string, string> = { x: "Posició X", y: "Posició Y", escala: "Escala", rotacio: "Rotació", opacitat: "Opacitat", volum: "Volum" };
  if (fixos[prop]) return fixos[prop];
  if (prop.startsWith("fx:")) {
    const [, inst, param] = prop.split(":");
    const llista = c && "efectes" in c ? c.efectes ?? [] : [];
    const aud = c && (c.tipus === "video" || c.tipus === "audio") ? c.audio.efectes : [];
    const ef = [...llista, ...aud].find((x) => x.id === inst);
    const def = ef ? defEfecte(ef.efecte) : null;
    const p = def?.params.find((x) => x.id === param);
    return def ? `${def.nom} · ${p?.nom ?? param}` : param;
  }
  if (prop.startsWith("mask:")) {
    const camp = prop.split(":")[2];
    return `Màscara · ${{ cx: "X", cy: "Y", w: "Amplada", h: "Alçada", rotacio: "Rotació" }[camp] ?? camp}`;
  }
  return prop;
}

const PASSOS = [1 / 30, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];

/** Pas major del regle perquè les etiquetes no es trepitgin (≥ 64 px) */
export function pasRegle(pps: number, minPx = 64): { major: number; menor: number } {
  const major = PASSOS.find((p) => p * pps >= minPx) ?? 300;
  const menor = PASSOS.slice()
    .reverse()
    .find((p) => p < major && p * pps >= 8 && Math.abs(major / p - Math.round(major / p)) < 1e-6) ?? major;
  return { major, menor };
}

/** Durada (s) de la cel·la de miniatura d'un sprite */
export const MAX_CELES = 80;
