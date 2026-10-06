/**
 * Utilitats de presentació del sistema de permisos (sense dependències de BD
 * ni del contracte): dates relatives en català, descàrregues i comptadors.
 */

const DIA = 86_400_000;

/** Dies sencers entre ara i `iso` (negatiu si ja ha passat). */
export function diesFins(iso: string, ara: Date = new Date()): number {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return Number.NaN;
  const a = new Date(ara.getFullYear(), ara.getMonth(), ara.getDate()).getTime();
  const b = new Date(new Date(t).getFullYear(), new Date(t).getMonth(), new Date(t).getDate()).getTime();
  return Math.round((b - a) / DIA);
}

/** «avui», «demà», «en 5 dies», «fa 3 dies», «ahir». */
export function relatiuDies(dies: number): string {
  if (Number.isNaN(dies)) return "";
  if (dies === 0) return "avui";
  if (dies === 1) return "demà";
  if (dies === -1) return "ahir";
  return dies > 0 ? `en ${dies} dies` : `fa ${-dies} dies`;
}

export function dataCurta(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

export function dataHora(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("ca-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** «fa 5 min», «fa 2 h», «fa 3 dies» (per a l'activitat). */
export function faRelatiu(iso: string, ara: Date = new Date()): string {
  const diff = ara.getTime() - new Date(iso).getTime();
  if (Number.isNaN(diff)) return "";
  const min = Math.round(diff / 60_000);
  if (min < 1) return "ara mateix";
  if (min < 60) return `fa ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `fa ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "ahir" : `fa ${d} dies`;
}

/** Plural català senzill: plural(3, "permís", "permisos"). */
export function plural(n: number, sing: string, plur: string): string {
  return `${n} ${n === 1 ? sing : plur}`;
}

/** Descarrega un text com a fitxer (CSV/JSON) des del navegador. */
export function descarregar(nom: string, contingut: string, mime: string) {
  const blob = new Blob([contingut], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** CSV amb separador «;» (Excel en català) i BOM perquè s'obri bé en UTF-8. */
export function aCsv(files: Array<Array<string | number | null | undefined>>): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + files.map((f) => f.map(esc).join(";")).join("\r\n");
}

/** Normalitza per a cerques (minúscules, sense accents). */
export function normalitza(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}
