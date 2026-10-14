/** Atles (client) — formatadors en català. Mòdul PUR. */

import type { AtlesComptador } from "@/lib/atles-contracte";

const nf = new Intl.NumberFormat("ca-ES");

export function nombre(n: number | null | undefined): string {
  return n === null || n === undefined || Number.isNaN(n) ? "—" : nf.format(n);
}

export function comptador(c: AtlesComptador | null | undefined): string {
  if (c === null || c === undefined) return "—";
  return typeof c === "number" ? nf.format(c) : c;
}

export function percentatge(n: number | null | undefined, decimals = 0): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  // Espai no separable: el «%» no queda mai sol a la línia següent
  return `${n.toLocaleString("ca-ES", { maximumFractionDigits: decimals })}\u00a0%`;
}

export function habitants(n: number | null | undefined): string {
  return n === null || n === undefined ? "Població desconeguda" : `${nf.format(n)} hab.`;
}

/** Temps relatiu curt: "ara mateix", "fa 5 min", "fa 3 dies", "fa 2 mesos". */
export function tempsRelatiu(iso: string | Date | null | undefined, ara: Date = new Date()): string {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const s = Math.round((ara.getTime() - d.getTime()) / 1000);
  if (Number.isNaN(s)) return "—";
  if (s < 45) return "ara mateix";
  const min = Math.round(s / 60);
  if (min < 60) return `fa ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `fa ${h} h`;
  const dies = Math.round(h / 24);
  if (dies < 31) return dies === 1 ? "ahir" : `fa ${dies} dies`;
  const mesos = Math.round(dies / 30.4);
  if (mesos < 12) return mesos === 1 ? "fa 1 mes" : `fa ${mesos} mesos`;
  const anys = Math.round(mesos / 12);
  return anys === 1 ? "fa 1 any" : `fa ${anys} anys`;
}

export function dataCurta(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return d.toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

export function dies(n: number): string {
  return n === 1 ? "1 dia" : `${nf.format(n)} dies`;
}

/** Plural simple: plural(3, "municipi", "municipis") → "3 municipis". */
export function plural(n: number, sing: string, pl: string): string {
  return `${nf.format(n)} ${n === 1 ? sing : pl}`;
}
