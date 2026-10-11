/**
 * Format de temps ÚNIC de l'editor (docs/altaveu/revisio-ui.md §2.3):
 *   - dins la línia de temps: `m:ss,d` → «0:05,4» (coma decimal, una xifra);
 *   - referència a l'origen (ple): `h:mm:ss` → «0:30:22»;
 *   - durades a llistes: `m:ss` → «0:46».
 * Sempre amb `font-mono tabular-nums` a la UI.
 */

export function formatTC(s: number, decimals = 1): string {
  const neg = s < 0;
  const t = Math.abs(s) + (decimals ? 0 : 1e-6);
  let m = Math.floor(t / 60);
  let sec = t - m * 60;
  // Evita «0:60,0» per arrodoniment
  const f = Math.pow(10, decimals);
  sec = Math.round(sec * f) / f;
  if (sec >= 60) {
    m += 1;
    sec -= 60;
  }
  const ss = decimals ? sec.toFixed(decimals).padStart(3 + decimals, "0").replace(".", ",") : String(Math.floor(sec)).padStart(2, "0");
  return `${neg ? "−" : ""}${m}:${ss}`;
}

export function formatOrigen(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

export function formatDurada(s: number): string {
  return formatTC(Math.round(s), 0);
}

/** «1 minut 23 segons» (aria-valuetext) */
export function tempsLlegible(s: number): string {
  const t = Math.max(0, Math.round(s * 10) / 10);
  const m = Math.floor(t / 60);
  const sec = Math.round((t - m * 60) * 10) / 10;
  const ps = `${String(sec).replace(".", ",")} ${sec === 1 ? "segon" : "segons"}`;
  return m ? `${m} ${m === 1 ? "minut" : "minuts"} ${ps}` : ps;
}

/** Nombre amb coma decimal */
export function formatNum(v: number, decimals = 2): string {
  const f = Math.pow(10, decimals);
  const r = Math.round(v * f) / f;
  return String(r).replace(".", ",").replace("-", "−");
}

/** Interpreta «1:23,4», «83,4», «0:30:22» o «−1,5» com a segons */
export function parseTemps(text: string): number | null {
  const t = text.trim().replace(/−/g, "-").replace(",", ".");
  if (!t) return null;
  const neg = t.startsWith("-");
  const parts = t.replace(/^[-+]/, "").split(":").map((p) => Number(p));
  if (parts.some((p) => !Number.isFinite(p))) return null;
  const s = parts.reduce((acc, p) => acc * 60 + p, 0);
  return neg ? -s : s;
}

export function parseNum(text: string): number | null {
  const v = Number(text.trim().replace(/−/g, "-").replace(",", ".").replace(/[^\d.+-eE]/g, ""));
  return Number.isFinite(v) ? v : null;
}

/** Encaixa al fotograma */
export function alFotograma(t: number, fps: number): number {
  return Math.round(t * fps) / fps;
}
