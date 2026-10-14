/**
 * Atles — concordança de nombre i ordinals per als textos generats al servidor
 * (alertes, validacions, criteris). Mòdul PUR.
 */

/** pl(1, "membre", "membres") → "1 membre"; pl(3, …) → "3 membres". */
export function pl(n: number, sing: string, plur: string): string {
  return `${n} ${Math.abs(n) === 1 ? sing : plur}`;
}

/** Ordinal abreujat en català (masculí): 1r, 2n, 3r, 4t, 5è… */
export function ordinal(n: number): string {
  const k = Math.trunc(n);
  if (k === 1 || k === 3) return `${k}r`;
  if (k === 2) return `${k}n`;
  if (k === 4) return `${k}t`;
  return `${k}è`;
}

/** «Falta 1 …» / «Falten N …» */
export function falten(n: number, sing: string, plur: string): string {
  return `${Math.abs(n) === 1 ? "Falta" : "Falten"} ${pl(n, sing, plur)}`;
}
