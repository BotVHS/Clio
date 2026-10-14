/**
 * Simulador de llista municipal (lògica pura, testejada): manté una llista ordenada de
 * titulars i suplents, la reordena i la valida amb lib/atles-candidatura.ts (mida del ple,
 * buits, paritat, suplents). L'ordre és implícit: posició dins el grup (1-based).
 */

import { proposaOrdreParitari, validaLlista, type ReglaParitat, type ValidacioLlista } from "@/lib/atles-candidatura";
import type { AtlesCandidat, AtlesCandidatEstat, AtlesSexe } from "@/lib/atles-contracte";

export interface ElementLlista {
  /** Clau estable a la UI */
  key: string;
  /** null = candidat hipotètic (només per simular; no es pot desar) */
  personaId: string | null;
  nom: string;
  sexe: AtlesSexe | null;
  suplent: boolean;
  estat: AtlesCandidatEstat;
  acceptacioSignada: boolean;
  elegibilitatVerificada: boolean;
  excepcioMilitancia: boolean;
  notes: string | null;
}

export function deCandidats(c: ReadonlyArray<AtlesCandidat>): ElementLlista[] {
  return [...c]
    .sort((a, b) => Number(a.suplent) - Number(b.suplent) || a.ordre - b.ordre)
    .map((x) => ({
      key: x.id,
      personaId: x.persona.id,
      nom: x.persona.nom ?? "Persona (nom no visible)",
      sexe: x.persona.sexe,
      suplent: x.suplent,
      estat: x.estat,
      acceptacioSignada: x.acceptacioSignada,
      elegibilitatVerificada: x.elegibilitatVerificada,
      excepcioMilitancia: x.excepcioMilitancia,
      notes: x.notes,
    }));
}

/** Titulars primer i suplents després (invariant de la llista). */
export function normalitzaOrdre(l: ReadonlyArray<ElementLlista>): ElementLlista[] {
  return [...l.filter((x) => !x.suplent), ...l.filter((x) => x.suplent)];
}

export const titulars = (l: ReadonlyArray<ElementLlista>) => l.filter((x) => !x.suplent);
export const suplents = (l: ReadonlyArray<ElementLlista>) => l.filter((x) => x.suplent);

/** Mou un element una posició amunt (-1) o avall (+1) dins el seu grup; als extrems canvia de grup. */
export function mou(l: ReadonlyArray<ElementLlista>, key: string, delta: -1 | 1): ElementLlista[] {
  const n = normalitzaOrdre(l);
  const i = n.findIndex((x) => x.key === key);
  if (i < 0) return n;
  const el = n[i];
  const grup = el.suplent ? suplents(n) : titulars(n);
  const j = grup.indexOf(el);
  // Primer suplent que puja → últim titular; últim titular que baixa → primer suplent
  if (delta === -1 && j === 0 && el.suplent) return normalitzaOrdre(n.map((x) => (x.key === key ? { ...x, suplent: false } : x)));
  if (delta === 1 && j === grup.length - 1 && !el.suplent) return normalitzaOrdre(n.map((x) => (x.key === key ? { ...x, suplent: true } : x)));
  const k = i + delta;
  if (k < 0 || k >= n.length) return n;
  const out = [...n];
  [out[i], out[k]] = [out[k], out[i]];
  return normalitzaOrdre(out);
}

/** Col·loca l'element `key` a la posició `index` (0-based dins la llista conjunta) del grup indicat. */
export function colloca(l: ReadonlyArray<ElementLlista>, key: string, suplent: boolean, index: number): ElementLlista[] {
  const n = normalitzaOrdre(l);
  const el = n.find((x) => x.key === key);
  if (!el) return n;
  const resta = n.filter((x) => x.key !== key);
  const grup = resta.filter((x) => x.suplent === suplent);
  const altres = resta.filter((x) => x.suplent !== suplent);
  const pos = Math.max(0, Math.min(grup.length, index));
  grup.splice(pos, 0, { ...el, suplent });
  return suplent ? [...altres, ...grup] : [...grup, ...altres];
}

export function canviaGrup(l: ReadonlyArray<ElementLlista>, key: string): ElementLlista[] {
  return normalitzaOrdre(l.map((x) => (x.key === key ? { ...x, suplent: !x.suplent } : x)));
}

export function treu(l: ReadonlyArray<ElementLlista>, key: string): ElementLlista[] {
  return l.filter((x) => x.key !== key);
}

/** Afegeix com a titular si hi ha lloc al ple; si no, com a suplent. */
export function afegeix(l: ReadonlyArray<ElementLlista>, el: Omit<ElementLlista, "suplent">, ple: number): ElementLlista[] {
  const suplent = titulars(l).length >= ple;
  return normalitzaOrdre([...l, { ...el, suplent }]);
}

/**
 * Proposa una ordenació paritària de tota la llista (titulars + suplents en un sol ordre)
 * mantenint el número 1 i el nombre de titulars.
 */
export function proposaParitari(l: ReadonlyArray<ElementLlista>): ElementLlista[] {
  const n = normalitzaOrdre(l);
  if (n.length < 2) return n;
  const nTit = titulars(n).length;
  const ordenat = proposaOrdreParitari(n, n[0]);
  return ordenat.map((x, i) => ({ ...x, suplent: i >= nTit }));
}

/** Validació en viu amb la mateixa lògica que el servidor. */
export function valida(l: ReadonlyArray<ElementLlista>, poblacio: number | null, opts: { regla?: ReglaParitat; taulaSuplents?: Readonly<Record<string, number>> } = {}): ValidacioLlista {
  const n = normalitzaOrdre(l);
  let t = 0;
  let s = 0;
  return validaLlista(
    n.map((x) => ({
      ordre: x.suplent ? ++s : ++t,
      suplent: x.suplent,
      sexe: x.sexe,
      estat: x.estat,
      personaId: x.personaId ?? `hipotetic:${x.key}`,
      acceptacioSignada: x.acceptacioSignada,
      elegibilitatVerificada: x.elegibilitatVerificada,
    })),
    poblacio,
    opts
  );
}

/**
 * Claus dels elements que trenquen l'alternança: `posicionsConflicte` és 1-based dins
 * l'ordre conjunt de la validació (sense renúncies i, si no compten, sense suplents).
 */
export function clausConflicte(l: ReadonlyArray<ElementLlista>, v: ValidacioLlista, comptarSuplents = true): Set<string> {
  const conjunt = normalitzaOrdre(l).filter((x) => x.estat !== "RENUNCIA" && (comptarSuplents || !x.suplent));
  return new Set(v.paritat.posicionsConflicte.map((p) => conjunt[p - 1]?.key).filter((k): k is string => !!k));
}

/** Cos del PUT /candidats (només persones reals; ordre per grup). */
export function aPut(l: ReadonlyArray<ElementLlista>) {
  const n = normalitzaOrdre(l).filter((x) => x.personaId);
  let t = 0;
  let s = 0;
  return n.map((x) => ({
    personaId: x.personaId!,
    ordre: x.suplent ? ++s : ++t,
    suplent: x.suplent,
    estat: x.estat,
    acceptacioSignada: x.acceptacioSignada,
    elegibilitatVerificada: x.elegibilitatVerificada,
    excepcioMilitancia: x.excepcioMilitancia,
    notes: x.notes,
  }));
}

export function iguals(a: ReadonlyArray<ElementLlista>, b: ReadonlyArray<ElementLlista>): boolean {
  if (a.length !== b.length) return false;
  const na = normalitzaOrdre(a);
  const nb = normalitzaOrdre(b);
  return na.every((x, i) => {
    const y = nb[i];
    return x.key === y.key && x.suplent === y.suplent && x.estat === y.estat && x.acceptacioSignada === y.acceptacioSignada && x.elegibilitatVerificada === y.elegibilitatVerificada;
  });
}
