/**
 * Utilitats compartides dels pintors (vegeu ./tipus.ts). Pur: navegador i Node.
 */

import { FONTS, type FontId } from "../../base";
import type { Ctx2D, EntornPintura } from "./tipus";

export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
export const clamp01 = (x: number): number => clamp(x, 0, 1);

/** Progrés 0..1 d'una animació que comença a `inici` i dura `durada` */
export function progres(t: number, inici: number, durada: number): number {
  if (durada <= 0) return t >= inici ? 1 : 0;
  return clamp01((t - inici) / durada);
}

/** Corbes de facilitat (les mateixes a tot arreu) */
export const facilita = {
  lineal: (x: number) => x,
  suau: (x: number) => x * x * (3 - 2 * x),
  sortida: (x: number) => 1 - (1 - x) * (1 - x) * (1 - x),
  entrada: (x: number) => x * x * x,
  rebot: (x: number) => {
    // sortida amb un petit excés (back out)
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  },
} as const;

export function rgbDe(hex: string | null | undefined): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  const v = m ? parseInt(m[1], 16) : 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function rgba(hex: string | null | undefined, a = 1): string {
  const [r, g, b] = rgbDe(hex);
  return `rgba(${r},${g},${b},${clamp01(a)})`;
}

/** Barreja lineal de dos colors hex */
export function barrejaColor(a: string, b: string, t: number): string {
  const x = rgbDe(a);
  const y = rgbDe(b);
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * clamp01(t)));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Lluminositat relativa (0 fosc .. 1 clar) per triar text clar/fosc sobre un color */
export function lluminositat(hex: string): number {
  const [r, g, b] = rgbDe(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function textSobre(fons: string): string {
  return lluminositat(fons) > 0.4 ? "#111111" : "#FFFFFF";
}

/** Pes disponible més proper (evita negretes sintètiques diferents al navegador i a Skia) */
export function pesMesProper(disponibles: number[], pes: number): number {
  if (!disponibles.length) return pes;
  return disponibles.reduce((m, p) => (Math.abs(p - pes) < Math.abs(m - pes) ? p : m), disponibles[0]);
}

/** Pesos dels TTF inclosos (public/fonts/altaveu/fonts.css) */
export const PESOS_FONTS: Record<FontId, number[]> = {
  inter: [400, 600, 800, 900],
  montserrat: [800, 900],
  "archivo-black": [400],
  atkinson: [400, 700],
};

/** Cadena `font` de Canvas 2D */
export function fontCss(entorn: EntornPintura, font: FontId, px: number, pes?: number | null, fontActiu?: string | null): string {
  const p = pesMesProper(entorn.pesos(font, fontActiu), pes ?? FONTS[font]?.pes ?? 400);
  return `${p} ${Math.max(1, Math.round(px * 100) / 100)}px ${entorn.familia(font, fontActiu)}`;
}

/** Entorn mínim (tests, valors per defecte): famílies CSS de FONTS sense fonts pujades ni imatges */
export const ENTORN_BASIC: EntornPintura = {
  familia: (font) => `"${FONTS[font]?.familia ?? "Inter"}"`,
  pesos: (font) => PESOS_FONTS[font] ?? [400],
  imatge: () => null,
  lottie: () => null,
};

/** Rectangle arrodonit (sense dependre de ctx.roundRect, que no tenen tots els navegadors antics) */
export function camiRectangle(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number, nou = true): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (nou) ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  if (rr) ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  if (rr) ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  if (rr) ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  if (rr) ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

/** Text tallat amb «…» perquè hi càpiga en `max` px */
export function retalla(ctx: Ctx2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let a = 0;
  let b = text.length;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    if (ctx.measureText(`${text.slice(0, m)}…`).width <= max) a = m;
    else b = m - 1;
  }
  return `${text.slice(0, a).trimEnd()}…`;
}

/** Paraules en línies d'amplada màxima `max` (respecta els «\n») */
export function partirLinies(ctx: Ctx2D, text: string, max: number, maxLinies = 99): string[] {
  const out: string[] = [];
  for (const par of text.split("\n")) {
    const paraules = par.split(/\s+/).filter(Boolean);
    let actual = "";
    for (const p of paraules) {
      const prova = actual ? `${actual} ${p}` : p;
      if (!actual || ctx.measureText(prova).width <= max) actual = prova;
      else {
        out.push(actual);
        actual = p;
      }
    }
    out.push(actual);
  }
  if (out.length > maxLinies) {
    const tallades = out.slice(0, maxLinies);
    tallades[maxLinies - 1] = retalla(ctx, `${tallades[maxLinies - 1]} ${out.slice(maxLinies).join(" ")}`, max);
    return tallades;
  }
  return out;
}

/** Format d'un número amb coma decimal i separador de milers (català) */
export function formatNumero(v: number, decimals = 0): string {
  const s = Math.abs(v).toFixed(Math.max(0, Math.min(4, decimals)));
  const [ent, dec] = s.split(".");
  const amb = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${v < 0 ? "−" : ""}${amb}${dec ? `,${dec}` : ""}`;
}

/** «m:ss», «h:mm:ss» o «ss» */
export function formatTemps(s: number, format: "mm:ss" | "hh:mm:ss" | "ss" | "mm:ss,d"): string {
  const neg = s < 0;
  const t = Math.abs(s);
  if (format === "ss") return `${neg ? "−" : ""}${Math.floor(t)}`;
  if (format === "mm:ss,d") {
    const m = Math.floor(t / 60);
    const r = t - m * 60;
    return `${neg ? "−" : ""}${m}:${Math.floor(r).toString().padStart(2, "0")},${Math.floor((r % 1) * 10)}`;
  }
  const tt = Math.floor(t + 1e-6);
  const h = Math.floor(tt / 3600);
  const m = Math.floor((tt % 3600) / 60);
  const ss = tt % 60;
  if (format === "hh:mm:ss" || h > 0) return `${neg ? "−" : ""}${h}:${m.toString().padStart(2, "0")}:${ss.toString().padStart(2, "0")}`;
  return `${neg ? "−" : ""}${m}:${ss.toString().padStart(2, "0")}`;
}
