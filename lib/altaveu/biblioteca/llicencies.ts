/**
 * Altaveu v3 (P6) — avisos de llicència de la biblioteca (crèdits). Pur.
 * public/altaveu/biblioteca/LICENSES.txt el genera scripts/altaveu/importa-gl-transitions.ts
 * amb el text MIT/BSD de gl-transitions i aquestes línies.
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const LLICENCIES_EFECTES: string[] = [
  "2. glfx.js 0.0.4 — https://github.com/evanw/glfx.js (efectes estilitzats adaptats)",
  "",
  "Copyright (C) 2011 by Evan Wallace",
  "",
  "Permission is hereby granted, free of charge, to any person obtaining a copy",
  'of this software and associated documentation files (the "Software"), to deal',
  "in the Software without restriction, including without limitation the rights",
  "to use, copy, modify, merge, publish, distribute, sublicense, and/or sell",
  "copies of the Software, and to permit persons to whom the Software is",
  "furnished to do so, subject to the following conditions:",
  "",
  "The above copyright notice and this permission notice shall be included in",
  "all copies or substantial portions of the Software.",
  "",
  'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
  "IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,",
  "FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE",
  "AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER",
  "LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,",
  "OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN",
  "THE SOFTWARE.",
  "",
  "3. Obra pròpia de Clio (MIT): embolcall GLSL comú, transicions v3 (ports de",
  "   libavfilter/vf_xfade.c, LGPL, reescrites en GLSL), glitch, gra animat i",
  "   l'anàlisi de flaixos.",
  "",
];

/** Línia de crèdit d'una entrada («Remolí — Sergey Kosarevsky · MIT · gl-transitions@1.74.0/…») */
export function creditEntrada(e: EntradaBiblioteca): string {
  return `${e.nom} — ${e.autoria.autor} · ${e.llicencia.spdx}${e.autoria.font ? ` · ${e.autoria.font}` : ""}`;
}
