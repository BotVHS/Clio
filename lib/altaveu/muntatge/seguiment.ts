/**
 * Altaveu v3 (C5) — SEGUIMENT MANUAL ASSISTIT (pur). L'usuari marca, fotograma
 * a fotograma (o cada pocs fotogrames), on és un objecte al visor; entre punts
 * s'interpola linealment. Altres clips (text, adhesiu, capa, vídeo) o les
 * seves màscares (difuminat, pixelat) poden SEGUIR el punt: l'expansor
 * «seguiment» (lib/altaveu/expansors/seguiment.ts) ho converteix en
 * fotogrames clau x/y (o `mask:<id>:cx/cy`) abans d'avaluar o renderitzar.
 *
 * Temps: els punts són relatius a l'inici del clip seguit (`Seguiment.clipId`);
 * es converteixen a temps de línia amb l'inici d'aquell clip.
 */

import type { Clip, Edicio, Keyframe, Seguiment } from "../edicio";

/** Extensions (lib/altaveu/extensions/p3.ts) per als clips que no tenen el camp `seguiment` del model */
export const CLAU_SEGUIMENT = "p3.seguiment";
export const CLAU_SEGUIMENT_MASCARES = "p3.seguiment-mascares";

export interface VincleSeguiment {
  seguimentId: string;
  /** desplaçament normalitzat respecte del punt */
  dx: number;
  dy: number;
  /** també segueix l'escala del punt (si el seguiment en té) */
  escala?: boolean;
}

export interface VincleMascara {
  mascaraId: string;
  seguimentId: string;
  dx: number;
  dy: number;
}

const r4 = (x: number) => Math.round(x * 10000) / 10000;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Punt (interpolat linealment) del seguiment al temps relatiu `t` del clip seguit. */
export function puntSeguiment(s: Pick<Seguiment, "punts">, t: number): { x: number; y: number; escala: number } | null {
  const p = s.punts;
  if (!p.length) return null;
  if (t <= p[0].t) return { x: p[0].x, y: p[0].y, escala: p[0].escala ?? 1 };
  const ult = p[p.length - 1];
  if (t >= ult.t) return { x: ult.x, y: ult.y, escala: ult.escala ?? 1 };
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i];
    const b = p[i + 1];
    if (t >= a.t && t < b.t) {
      const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, escala: (a.escala ?? 1) + ((b.escala ?? 1) - (a.escala ?? 1)) * f };
    }
  }
  return { x: ult.x, y: ult.y, escala: ult.escala ?? 1 };
}

/** Vincle d'un clip a un seguiment (camp del model o extensió) */
export function vincleDe(c: Clip): VincleSeguiment | null {
  if ("seguiment" in c && c.seguiment) return c.seguiment;
  const v = c.ext?.[CLAU_SEGUIMENT];
  return v && typeof v === "object" ? (v as VincleSeguiment) : null;
}

export function vinclesMascares(c: Clip): VincleMascara[] {
  const v = c.ext?.[CLAU_SEGUIMENT_MASCARES];
  return Array.isArray(v) ? (v as VincleMascara[]) : [];
}

/**
 * Fotogrames clau (temps relatiu a `desti`) que segueixen un seguiment amb un
 * desplaçament. Només els punts que cauen dins del clip destí (més els extrems
 * interpolats a les vores perquè el moviment no comenci tard).
 */
export function keyframesSeguiment(e: Edicio, s: Seguiment, desti: { inici: number; durada: number }, dx: number, dy: number): { x: Keyframe[]; y: Keyframe[]; escala: Keyframe[] } | null {
  if (!s.punts.length) return null;
  const seguit = trobaClipQualsevol(e, s.clipId);
  if (!seguit) return null;
  const offset = seguit.inici - desti.inici;
  const ts = new Set<number>();
  for (const p of s.punts) {
    const t = r3(p.t + offset);
    if (t >= -1e-6 && t <= desti.durada + 1e-6) ts.add(Math.max(0, t));
  }
  ts.add(0);
  ts.add(r3(desti.durada));
  const x: Keyframe[] = [];
  const y: Keyframe[] = [];
  const escala: Keyframe[] = [];
  for (const t of Array.from(ts).sort((a, b) => a - b)) {
    const p = puntSeguiment(s, t - offset)!;
    x.push({ t, v: r4(p.x + dx), interp: "lineal" });
    y.push({ t, v: r4(p.y + dy), interp: "lineal" });
    escala.push({ t, v: r4(p.escala), interp: "lineal" });
  }
  return { x, y, escala };
}

function trobaClipQualsevol(e: Edicio, id: string): Clip | null {
  for (const p of e.pistes) for (const c of p.clips as Clip[]) if (c.id === id) return c;
  return null;
}
