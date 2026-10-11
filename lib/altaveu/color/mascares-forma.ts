/**
 * Valor d'una màscara rectangle/el·lipse (port pur de `valorMascara` de
 * lib/altaveu/render/filtres.ts, que és només de servidor) i rasterització
 * genèrica de qualsevol màscara geomètrica per a la previsualització.
 */

import type { Mascara } from "../edicio";
import { clamp01 } from "./comuns";
import { rasteritzaBezier } from "./mascares";

export function valorRectElipse(m: Pick<Mascara, "forma" | "cx" | "cy" | "w" | "h" | "rotacio" | "ploma" | "invertida">, u: number, v: number, Wref: number, Href: number, expansio = 0): number {
  const dx = (u - m.cx) * Wref;
  const dy = (v - m.cy) * Href;
  const a = (m.rotacio * Math.PI) / 180;
  const rx = dx * Math.cos(a) + dy * Math.sin(a);
  const ry = dy * Math.cos(a) - dx * Math.sin(a);
  const sa = Math.max((m.w * Wref) / 2, 0.5);
  const sb = Math.max((m.h * Href) / 2, 0.5);
  const d = (m.forma === "rectangle" ? Math.min(sa - Math.abs(rx), sb - Math.abs(ry)) : (1 - Math.hypot(rx / sa, ry / sb)) * Math.min(sa, sb)) + expansio;
  const val = m.ploma > 0 ? clamp01(d / m.ploma + 0.5) : d >= 0 ? 1 : 0;
  return m.invertida ? 1 - val : val;
}

/** Rasterització (fila 0 = dalt, 0..255) d'una màscara geomètrica; el qualificador no en té (depèn dels píxels). */
export function rasteritzaMascara(m: Mascara, w: number, h: number, Wref: number, Href: number, expansio = 0): Uint8Array | null {
  if (m.forma === "qualificador") return null;
  if (m.forma === "bezier") return rasteritzaBezier(m, w, h, Wref, Href, expansio);
  const out = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out[j * w + i] = Math.round(valorRectElipse(m, (i + 0.5) / w, (j + 0.5) / h, Wref, Href, expansio) * 255);
  return out;
}
