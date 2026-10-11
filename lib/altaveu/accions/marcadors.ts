/**
 * Accions de MARCADORS (exemple migrat al patró v3: un grup d'accions = un
 * fitxer a lib/altaveu/accions/<grup>.ts, reexportat a ./index.ts). Propietari
 * d'aquí endavant: P6 (F6: marcadors amb notes, rang i llista).
 */

import { nouId } from "../base";
import type { Edicio, Marcador } from "../edicio";
import { muta, r3 } from "./comuns";

export function afegeixMarcador(e0: Edicio, t: number, opcions: Partial<Omit<Marcador, "id" | "t">> = {}): { e: Edicio; id: string } {
  const id = nouId("m");
  const e = muta(e0, (e) => {
    const n = e.marcadors.length + 1;
    e.marcadors.push({
      id,
      t: r3(Math.max(0, t)),
      nom: opcions.nom ?? `Marcador ${n}`,
      color: opcions.color ?? "#E2B93B",
      tipus: opcions.tipus ?? "nota",
      ...(opcions.nota != null ? { nota: opcions.nota } : {}),
      ...(opcions.durada != null ? { durada: r3(Math.max(0, opcions.durada)) } : {}),
    });
  });
  return { e, id };
}

export function actualitzaMarcador(e0: Edicio, id: string, canvi: Partial<Omit<Marcador, "id">>): Edicio {
  if (!e0.marcadors.some((m) => m.id === id)) return e0;
  return muta(e0, (e) => {
    const m = e.marcadors.find((x) => x.id === id)!;
    Object.assign(m, canvi);
  });
}

export function eliminaMarcador(e0: Edicio, id: string): Edicio {
  if (!e0.marcadors.some((m) => m.id === id)) return e0;
  return muta(e0, (e) => {
    e.marcadors = e.marcadors.filter((m) => m.id !== id);
  });
}

/** Text de capítols per a YouTube («0:00 Títol») a partir dels marcadors de tipus capítol */
export function textCapitols(e: Edicio): string {
  const caps = e.marcadors.filter((m) => m.tipus === "capitol").sort((a, b) => a.t - b.t);
  if (!caps.length) return "";
  if (caps[0].t > 0.5) caps.unshift({ id: "_", t: 0, nom: "Inici", color: "", tipus: "capitol" });
  return caps
    .map((m) => {
      const s = Math.floor(m.t);
      const h = Math.floor(s / 3600);
      const mm = Math.floor((s % 3600) / 60);
      const ss = String(s % 60).padStart(2, "0");
      return `${h ? `${h}:${String(mm).padStart(2, "0")}` : mm}:${ss} ${m.nom}`;
    })
    .join("\n");
}
