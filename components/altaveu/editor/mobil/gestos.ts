/**
 * Gestos tàctils de la línia de temps mòbil (pur, sense DOM; provat a
 * __tests__/altaveu-mobil-gestos.test.ts).
 *
 * Un dit sobre un clip:
 *   - es mou > LLINDAR_MOVIMENT abans de RETARD_LLARG → és un DESPLAÇAMENT
 *     (scroll natiu de la línia de temps; el clip no es mou mai per error);
 *   - s'hi queda RETARD_LLARG sense moure's → PRESSIÓ LLARGA (vibració curta):
 *       · si s'aixeca sense moure's → MENÚ contextual del clip;
 *       · si es mou → ARROSSEGA el clip (temps i pista), amb auto-scroll a les
 *         vores i imantació;
 *   - s'aixeca abans → TOC (selecciona).
 * Dos dits: pinça (zoom). Nanses de retall: zona tàctil ≥ MIDA_TACTIL.
 */

import { pistaPrincipal, type Edicio, type Pista } from "@/lib/altaveu/edicio";

export const LLINDAR_MOVIMENT = 10; // px
export const RETARD_LLARG = 420; // ms
export const MIDA_TACTIL = 44; // px (WCAG 2.5.5 / HIG)
export const VORA_AUTOSCROLL = 56; // px des de la vora
export const VELOCITAT_AUTOSCROLL = 14; // px per fotograma (màxim)
export const IMANT_PX = 12;
export const PPS_MIN = 6;
export const PPS_MAX = 400;

export type FaseGest = "pendent" | "desplaca" | "llarg" | "arrossega";
export type FinalGest = "toc" | "menu" | "arrossegat" | "res";

export class GestClip {
  fase: FaseGest = "pendent";
  dx = 0;
  dy = 0;

  constructor(
    readonly x0: number,
    readonly y0: number,
    readonly t0: number,
  ) {}

  /** El temporitzador de pressió llarga (o qualsevol moment): passa a «llarg» si cal */
  tic(ara: number): FaseGest {
    if (this.fase === "pendent" && ara - this.t0 >= RETARD_LLARG) this.fase = "llarg";
    return this.fase;
  }

  mou(x: number, y: number, ara: number): FaseGest {
    this.dx = x - this.x0;
    this.dy = y - this.y0;
    const lluny = Math.hypot(this.dx, this.dy) > LLINDAR_MOVIMENT;
    this.tic(ara);
    if (this.fase === "pendent" && lluny) this.fase = "desplaca";
    else if (this.fase === "llarg" && lluny) this.fase = "arrossega";
    return this.fase;
  }

  /** El dit s'aixeca */
  allibera(ara: number): FinalGest {
    this.tic(ara);
    switch (this.fase) {
      case "pendent":
        return "toc";
      case "llarg":
        return "menu";
      case "arrossega":
        return "arrossegat";
      default:
        return "res";
    }
  }

  /** El navegador ha començat un scroll (pointercancel) */
  cancela(): FinalGest {
    const f = this.fase === "arrossega" ? "arrossegat" : "res";
    this.fase = "desplaca";
    return f;
  }

  /** Cal bloquejar el scroll natiu (touchmove.preventDefault) */
  get bloquejaScroll(): boolean {
    return this.fase === "llarg" || this.fase === "arrossega";
  }
}

/**
 * Velocitat d'auto-scroll (px/fotograma, negativa cap a l'esquerra) quan el dit
 * és a prop d'una vora del contenidor mentre s'arrossega un clip o una nansa.
 */
export function autoScroll(x: number, esquerra: number, dreta: number, vora = VORA_AUTOSCROLL, max = VELOCITAT_AUTOSCROLL): number {
  if (dreta - esquerra < vora * 3) return 0;
  if (x < esquerra + vora) return -Math.round(max * Math.min(1, (esquerra + vora - x) / vora));
  if (x > dreta - vora) return Math.round(max * Math.min(1, (x - (dreta - vora)) / vora));
  return 0;
}

/** Imanta `t` al punt més proper (capçal, vores de clips, 0) si és a menys de `px` píxels */
export function imanta(t: number, punts: number[], pps: number, px = IMANT_PX): { t: number; punt: number | null } {
  let millor: number | null = null;
  let d = px / Math.max(1e-6, pps);
  for (const p of punts) {
    const x = Math.abs(p - t);
    if (x <= d) {
      d = x;
      millor = p;
    }
  }
  return millor == null ? { t, punt: null } : { t: millor, punt: millor };
}

/**
 * Imanta un clip que es mou: prova l'inici i el final (inici + durada) i es queda
 * amb el desplaçament més petit.
 */
export function imantaClip(inici: number, durada: number, punts: number[], pps: number, px = IMANT_PX): { inici: number; punt: number | null } {
  const a = imanta(inici, punts, pps, px);
  const b = imanta(inici + durada, punts, pps, px);
  const da = a.punt == null ? Infinity : Math.abs(a.t - inici);
  const db = b.punt == null ? Infinity : Math.abs(b.t - (inici + durada));
  if (da === Infinity && db === Infinity) return { inici, punt: null };
  return da <= db ? { inici: a.t, punt: a.punt } : { inici: b.t - durada, punt: b.punt };
}

/** Fila (pista) sota una coordenada vertical; si és fora, la més propera */
export function filaAY<T extends { top: number; alt: number }>(y: number, files: T[]): T | null {
  if (!files.length) return null;
  for (const f of files) if (y >= f.top && y < f.top + f.alt) return f;
  return y < files[0].top ? files[0] : files[files.length - 1];
}

/** Zoom de pinça: píxels per segon nous a partir de la distància inicial i l'actual */
export function zoomPinca(pps0: number, d0: number, d: number): number {
  return Math.min(PPS_MAX, Math.max(PPS_MIN, pps0 * (Math.max(1, d) / Math.max(1, d0))));
}

/** Zona tàctil d'una nansa de retall: amplada ≥ MIDA_TACTIL, centrada a la vora (meitat fora del clip) */
export function zonaNansa(costat: "inici" | "fi", xClip: number, ampleClip: number): { left: number; width: number } {
  const w = MIDA_TACTIL;
  const x = costat === "inici" ? xClip : xClip + ampleClip;
  // Clips molt curts: les dues nanses no es trepitgen (cadascuna, com a molt, fins al mig)
  const mig = xClip + ampleClip / 2;
  if (costat === "inici") return { left: x - w / 2 - Math.max(0, x + w / 2 - mig), width: w };
  return { left: x - w / 2 + Math.max(0, mig - (x - w / 2)), width: w };
}

// ─── Files de pistes ──────────────────────────────────────────────────────────

export const ALT_PRINCIPAL = 56;
export const ALT_FILA = 44;

export interface Fila {
  pista: Pista;
  top: number;
  alt: number;
  principal: boolean;
}

/**
 * Files de la línia de temps mòbil: les visuals de dalt a baix (com a
 * l'escriptori: l'última pista, a dalt de tot), la principal i, a sota, TOTES
 * les pistes d'àudio (música, veu en off, efectes), de ≥ 44 px.
 */
export function filesMobil(e: Edicio): { files: Fila[]; alt: number } {
  const files: Fila[] = [];
  let top = 4;
  const principal = pistaPrincipal(e);
  for (const p of e.pistes.filter((x) => x.tipus !== "audio").reverse()) {
    const alt = p === principal ? ALT_PRINCIPAL : ALT_FILA;
    files.push({ pista: p, top, alt, principal: p === principal });
    top += alt + 2;
  }
  for (const p of e.pistes) {
    if (p.tipus !== "audio") continue;
    files.push({ pista: p, top, alt: ALT_FILA, principal: false });
    top += ALT_FILA + 2;
  }
  return { files, alt: top + 4 };
}
